import { Injectable, NgZone, signal } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';

/** Target ASR sample rate (strict — ASP does not resample). */
const TARGET_SAMPLE_RATE = 16000;

/** ~200 ms chunks at 16 kHz → 3200 samples (matches ~100–250 ms brief). */
const TARGET_CHUNK_MS = 0.2;
const TARGET_CHUNK_SAMPLES = Math.round(TARGET_SAMPLE_RATE * TARGET_CHUNK_MS); // 3200

@Injectable({
  providedIn: 'root',
})
export class RecitationAudioService {
  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;

  private workletNode: AudioWorkletNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private fallbackBuffer: Float32Array | null = null;
  private fallbackWriteIndex = 0;

  /** Actual AudioContext rate (may be 44100/48000 even if we request 16k). */
  private inputSampleRate = TARGET_SAMPLE_RATE;

  private isRecordingSubject = new BehaviorSubject<boolean>(false);
  isRecording$: Observable<boolean> = this.isRecordingSubject.asObservable();

  private volumeLevelSubject = new BehaviorSubject<number>(0);
  volumeLevel$: Observable<number> = this.volumeLevelSubject.asObservable();

  /**
   * Emits mono Float32 samples in [-1, 1], already resampled to 16 kHz.
   * Each chunk ≈ 200 ms (3200 samples @ 16 kHz).
   */
  private pcmChunkSubject = new Subject<Float32Array>();
  pcmChunk$: Observable<Float32Array> = this.pcmChunkSubject.asObservable();

  readonly chunkCount = signal(0);

  private animationFrameId: number | null = null;
  private workletRegistered = false;
  private loggedSampleRate = false;

  constructor(private ngZone: NgZone) {}

  async checkMicrophonePermission(): Promise<boolean> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      return true;
    } catch {
      return false;
    }
  }

  async startRecording(): Promise<boolean> {
    if (this.isRecordingSubject.value) return true;

    try {
      this.chunkCount.set(0);

      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
          sampleRate: TARGET_SAMPLE_RATE,
        },
      });

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      // Request 16 kHz; browsers often open at 44.1/48 kHz — we ALWAYS resample to 16 kHz.
      this.audioContext = new AudioCtx({ sampleRate: TARGET_SAMPLE_RATE });
      this.inputSampleRate = this.audioContext.sampleRate || TARGET_SAMPLE_RATE;
      this.loggedSampleRate = false;

      if (!this.loggedSampleRate) {
        this.loggedSampleRate = true;
        console.info(
          `[RecitationAudio] AudioContext ${this.inputSampleRate} Hz → resample to ${TARGET_SAMPLE_RATE} Hz mono float32`,
        );
      }

      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256;

      this.source = this.audioContext.createMediaStreamSource(this.mediaStream);
      this.source.connect(this.analyser);

      if (typeof this.audioContext.audioWorklet !== 'undefined') {
        await this.setupWorkletPipeline();
      } else {
        this.setupFallbackPipeline();
      }

      this.isRecordingSubject.next(true);
      this.startVolumeMonitoring();
      return true;
    } catch (err) {
      console.error('Failed to access microphone:', err);
      this.stopRecording();
      return false;
    }
  }

  stopRecording(): void {
    this.isRecordingSubject.next(false);
    this.volumeLevelSubject.next(0);

    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    if (this.workletNode) {
      this.workletNode.port.postMessage('stop');
      this.workletNode.disconnect();
      this.workletNode = null;
    }

    if (this.processor) {
      this.processor.disconnect();
      this.processor = null;
    }
    this.fallbackBuffer = null;
    this.fallbackWriteIndex = 0;

    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }

    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }

    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close();
      this.audioContext = null;
      this.workletRegistered = false;
    }
  }

  // ─── AudioWorklet Pipeline ────────────────────────────────────────────

  private async setupWorkletPipeline(): Promise<void> {
    if (!this.audioContext || !this.source) return;

    // Accumulate ~40 ms at the *actual* context rate, then resample to 16 kHz
    const inputChunkSamples = Math.max(
      128,
      Math.round(TARGET_CHUNK_MS * this.inputSampleRate),
    );

    if (!this.workletRegistered) {
      await this.audioContext.audioWorklet.addModule('pcm-chunk-worklet.js');
      this.workletRegistered = true;
    }

    this.workletNode = new AudioWorkletNode(this.audioContext, 'pcm-chunk-processor', {
      processorOptions: { chunkSize: inputChunkSamples },
    });

    this.workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
      if (!this.isRecordingSubject.value) return;
      const at16k = this.resampleTo16k(event.data, this.inputSampleRate);
      this.emitChunk(at16k);
    };

    this.source.connect(this.workletNode);
    // Silent sink — do not monitor mic into speakers (echo hurts ASR)
    const silent = this.audioContext.createGain();
    silent.gain.value = 0;
    this.workletNode.connect(silent);
    silent.connect(this.audioContext.destination);
  }

  // ─── ScriptProcessor fallback ─────────────────────────────────────────

  private setupFallbackPipeline(): void {
    if (!this.audioContext || !this.source) return;

    const inputChunkSamples = Math.max(
      128,
      Math.round(TARGET_CHUNK_MS * this.inputSampleRate),
    );

    this.processor = this.audioContext.createScriptProcessor(4096, 1, 1);
    this.fallbackBuffer = new Float32Array(inputChunkSamples);
    this.fallbackWriteIndex = 0;

    this.source.connect(this.processor);
    const silent = this.audioContext.createGain();
    silent.gain.value = 0;
    this.processor.connect(silent);
    silent.connect(this.audioContext.destination);

    this.processor.onaudioprocess = (e) => {
      if (!this.isRecordingSubject.value || !this.fallbackBuffer) return;

      const inputData = e.inputBuffer.getChannelData(0);
      let readIndex = 0;

      while (readIndex < inputData.length) {
        const remaining = inputChunkSamples - this.fallbackWriteIndex;
        const available = inputData.length - readIndex;
        const toCopy = Math.min(remaining, available);

        this.fallbackBuffer.set(
          inputData.subarray(readIndex, readIndex + toCopy),
          this.fallbackWriteIndex,
        );

        this.fallbackWriteIndex += toCopy;
        readIndex += toCopy;

        if (this.fallbackWriteIndex >= inputChunkSamples) {
          const raw = this.fallbackBuffer.slice(0);
          const at16k = this.resampleTo16k(raw, this.inputSampleRate);
          this.emitChunk(at16k);
          this.fallbackWriteIndex = 0;
        }
      }
    };
  }

  private emitChunk(samples: Float32Array): void {
    if (!samples.length) return;
    const clamped = this.clampFloat32(samples);
    this.ngZone.run(() => {
      this.pcmChunkSubject.next(clamped);
      this.chunkCount.update((c) => c + 1);
    });
  }

  /**
   * Linear resample to 16 kHz mono Float32 in [-1, 1].
   * ASP does not resample — this must run whenever AudioContext ≠ 16000.
   */
  private resampleTo16k(input: Float32Array, inputRate: number): Float32Array {
    if (!input.length) return new Float32Array(0);
    if (Math.abs(inputRate - TARGET_SAMPLE_RATE) < 1) {
      return this.clampFloat32(input);
    }

    const outLen = Math.max(1, Math.round((input.length * TARGET_SAMPLE_RATE) / inputRate));
    const out = new Float32Array(outLen);
    const ratio = inputRate / TARGET_SAMPLE_RATE;

    for (let i = 0; i < outLen; i++) {
      const srcPos = i * ratio;
      const i0 = Math.min(Math.floor(srcPos), input.length - 1);
      const i1 = Math.min(i0 + 1, input.length - 1);
      const t = srcPos - i0;
      out[i] = input[i0] * (1 - t) + input[i1] * t;
    }

    return this.clampFloat32(out);
  }

  /** Ensure PCM samples stay in [-1, 1] for ASR. */
  private clampFloat32(input: Float32Array): Float32Array {
    const out = input.slice(0);
    for (let i = 0; i < out.length; i++) {
      const v = out[i];
      if (v > 1) out[i] = 1;
      else if (v < -1) out[i] = -1;
      else if (!Number.isFinite(v)) out[i] = 0;
    }
    return out;
  }

  private startVolumeMonitoring(): void {
    const dataArray = new Uint8Array(this.analyser?.frequencyBinCount || 128);

    const updateVolume = () => {
      if (!this.isRecordingSubject.value || !this.analyser) return;

      this.analyser.getByteFrequencyData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) {
        sum += dataArray[i];
      }
      const average = sum / dataArray.length;
      const normalizedVolume = Math.min(100, Math.round((average / 128) * 100));

      this.ngZone.run(() => {
        this.volumeLevelSubject.next(normalizedVolume);
      });

      this.animationFrameId = requestAnimationFrame(updateVolume);
    };

    updateVolume();
  }
}
