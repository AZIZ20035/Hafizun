import { Injectable, NgZone } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class RecitationAudioService {
  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;

  private isRecordingSubject = new BehaviorSubject<boolean>(false);
  isRecording$: Observable<boolean> = this.isRecordingSubject.asObservable();

  private volumeLevelSubject = new BehaviorSubject<number>(0); // 0 to 100
  volumeLevel$: Observable<number> = this.volumeLevelSubject.asObservable();

  private pcmChunkSubject = new Subject<Int16Array>();
  pcmChunk$: Observable<Int16Array> = this.pcmChunkSubject.asObservable();

  private animationFrameId: number | null = null;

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
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256;

      this.source = this.audioContext.createMediaStreamSource(this.mediaStream);
      this.source.connect(this.analyser);

      this.processor = this.audioContext.createScriptProcessor(4096, 1, 1);
      this.source.connect(this.processor);
      this.processor.connect(this.audioContext.destination);

      this.processor.onaudioprocess = (e) => {
        if (!this.isRecordingSubject.value) return;
        const inputData = e.inputBuffer.getChannelData(0);
        const pcm16 = this.convertFloat32ToInt16(inputData);
        this.pcmChunkSubject.next(pcm16);
      };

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

    if (this.processor) {
      this.processor.disconnect();
      this.processor = null;
    }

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
    }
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

  private convertFloat32ToInt16(buffer: Float32Array): Int16Array {
    const l = buffer.length;
    const buf = new Int16Array(l);
    for (let i = 0; i < l; i++) {
      const s = Math.max(-1, Math.min(1, buffer[i]));
      buf[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return buf;
  }
}
