import { Injectable, NgZone, signal } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';

/** Number of samples per chunk at 16 kHz for ~200 ms. */
const CHUNK_SAMPLES = 3200;

@Injectable({
  providedIn: 'root',
})
export class RecitationAudioService {
  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;

  /** AudioWorklet path (primary) */
  private workletNode: AudioWorkletNode | null = null;

  /** ScriptProcessor fallback (deprecated, used when AudioWorklet unavailable) */
  private processor: ScriptProcessorNode | null = null;
  private fallbackBuffer: Float32Array | null = null;
  private fallbackWriteIndex = 0;

  private isRecordingSubject = new BehaviorSubject<boolean>(false);
  isRecording$: Observable<boolean> = this.isRecordingSubject.asObservable();

  private volumeLevelSubject = new BehaviorSubject<number>(0); // 0 to 100
  volumeLevel$: Observable<number> = this.volumeLevelSubject.asObservable();

  /**
   * Emits PCM Float32 Little-Endian audio chunks as Uint8Array.
   * Each chunk is ~200 ms of audio (3 200 samples × 4 bytes = 12 800 bytes).
   */
  private pcmChunkSubject = new Subject<Uint8Array>();
  pcmChunk$: Observable<Uint8Array> = this.pcmChunkSubject.asObservable();

  /** Running count of chunks emitted since the last startRecording(). */
  readonly chunkCount = signal(0);

  private animationFrameId: number | null = null;
  private workletRegistered = false;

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
          sampleRate: 16000,
        },
      });

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioContext = new AudioCtx({ sampleRate: 16000 });

      // ─── Analyser (volume monitoring) ──────────────────────────────
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256;

      this.source = this.audioContext.createMediaStreamSource(this.mediaStream);
      this.source.connect(this.analyser);

      // ─── Audio chunk pipeline ──────────────────────────────────────
      const useWorklet = typeof this.audioContext.audioWorklet !== 'undefined';

      if (useWorklet) {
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

    // Tear down worklet
    if (this.workletNode) {
      this.workletNode.port.postMessage('stop');
      this.workletNode.disconnect();
      this.workletNode = null;
    }

    // Tear down fallback processor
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

  // ─── AudioWorklet Pipeline (primary) ──────────────────────────────────

  private async setupWorkletPipeline(): Promise<void> {
    if (!this.audioContext || !this.source) return;

    // Register the processor module once per AudioContext lifetime
    if (!this.workletRegistered) {
      await this.audioContext.audioWorklet.addModule('pcm-chunk-worklet.js');
      this.workletRegistered = true;
    }

    this.workletNode = new AudioWorkletNode(
      this.audioContext,
      'pcm-chunk-processor',
      {
        processorOptions: { chunkSize: CHUNK_SAMPLES },
      },
    );

    this.workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
      if (!this.isRecordingSubject.value) return;
      const float32 = event.data;
      const bytes = new Uint8Array(float32.buffer, float32.byteOffset, float32.byteLength);
      this.pcmChunkSubject.next(bytes);
      this.chunkCount.update((c) => c + 1);
    };

    this.source.connect(this.workletNode);
    // WorkletNode doesn't produce audible output — connect to a dead end
    this.workletNode.connect(this.audioContext.destination);
  }

  // ─── ScriptProcessorNode Fallback ─────────────────────────────────────

  private setupFallbackPipeline(): void {
    if (!this.audioContext || !this.source) return;

    // Use a small buffer size for low latency; accumulate manually
    this.processor = this.audioContext.createScriptProcessor(4096, 1, 1);
    this.fallbackBuffer = new Float32Array(CHUNK_SAMPLES);
    this.fallbackWriteIndex = 0;

    this.source.connect(this.processor);
    this.processor.connect(this.audioContext.destination);

    this.processor.onaudioprocess = (e) => {
      if (!this.isRecordingSubject.value || !this.fallbackBuffer) return;

      const inputData = e.inputBuffer.getChannelData(0);
      let readIndex = 0;

      while (readIndex < inputData.length) {
        const remaining = CHUNK_SAMPLES - this.fallbackWriteIndex;
        const available = inputData.length - readIndex;
        const toCopy = Math.min(remaining, available);

        this.fallbackBuffer.set(
          inputData.subarray(readIndex, readIndex + toCopy),
          this.fallbackWriteIndex,
        );

        this.fallbackWriteIndex += toCopy;
        readIndex += toCopy;

        if (this.fallbackWriteIndex >= CHUNK_SAMPLES) {
          const chunk = this.fallbackBuffer.slice(0);
          const bytes = new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
          this.pcmChunkSubject.next(bytes);
          this.chunkCount.update((c) => c + 1);
          this.fallbackWriteIndex = 0;
        }
      }
    };
  }

  // ─── Volume Monitoring ────────────────────────────────────────────────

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

