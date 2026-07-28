import { Injectable, inject, NgZone } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { BehaviorSubject, Subject } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TokenService } from '@core/services/token.service';

export type HubConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

/**
 * SignalR client for `/hubs/recitation`.
 *
 * Required order:
 * connect (JWT) → StartStreaming(sessionId) → SendAudioChunk… → StopStreaming → disconnect
 * After auto-reconnect → StartStreaming(sessionId) again before sending audio.
 */
@Injectable({
  providedIn: 'root',
})
export class RecitationHubService {
  private readonly tokenService = inject(TokenService);
  private readonly ngZone = inject(NgZone);

  private connection: signalR.HubConnection | null = null;

  /** Session id passed to StartStreaming (kept across reconnects). */
  private streamingSessionId: string | null = null;

  /** False until StartStreaming succeeds; cleared while reconnecting. */
  private canSendAudio = false;

  private readonly stateSubject = new BehaviorSubject<HubConnectionState>('disconnected');
  readonly state$ = this.stateSubject.asObservable();

  private readonly partialTranscriptSubject = new Subject<string>();
  readonly partialTranscript$ = this.partialTranscriptSubject.asObservable();

  private readonly finalTranscriptSubject = new Subject<string>();
  readonly finalTranscript$ = this.finalTranscriptSubject.asObservable();

  private readonly asrErrorSubject = new Subject<string>();
  readonly asrError$ = this.asrErrorSubject.asObservable();

  private readonly asrSessionEndSubject = new Subject<void>();
  readonly asrSessionEnd$ = this.asrSessionEndSubject.asObservable();

  private get hubUrl(): string {
    const apiBase = environment.apiUrl.replace(/\/api\/?$/, '');
    return `${apiBase}/hubs/recitation`;
  }

  get isConnected(): boolean {
    return this.connection?.state === signalR.HubConnectionState.Connected;
  }

  get isStreaming(): boolean {
    return this.streamingSessionId !== null && this.canSendAudio;
  }

  get currentSessionId(): string | null {
    return this.streamingSessionId;
  }

  /**
   * Connect to `/hubs/recitation`. Hub is [Authorize] — JWT is required.
   */
  async connect(accessToken?: string | null): Promise<void> {
    if (this.connection?.state === signalR.HubConnectionState.Connected) {
      return;
    }

    if (this.connection) {
      await this.disconnect();
    }

    const initialToken = accessToken ?? this.tokenService.getAccessToken();
    if (!initialToken) {
      throw new Error('JWT access token is required to connect to the recitation hub.');
    }

    this.stateSubject.next('connecting');
    this.canSendAudio = false;

    this.connection = new signalR.HubConnectionBuilder()
      .withUrl(this.hubUrl, {
        accessTokenFactory: () => {
          const token = this.tokenService.getAccessToken() ?? accessToken ?? '';
          if (!token) {
            throw new Error('JWT access token missing during SignalR negotiate.');
          }
          return token;
        },
        transport:
          signalR.HttpTransportType.WebSockets |
          signalR.HttpTransportType.ServerSentEvents |
          signalR.HttpTransportType.LongPolling,
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000])
      .configureLogging(
        environment.production ? signalR.LogLevel.Warning : signalR.LogLevel.Information,
      )
      .build();

    this.bindServerEvents(this.connection);

    this.connection.onreconnecting(() => {
      // New connection id — must StartStreaming again before any audio
      this.canSendAudio = false;
      this.stateSubject.next('reconnecting');
    });

    this.connection.onreconnected(async () => {
      this.stateSubject.next('connected');
      if (!this.streamingSessionId || !this.connection) return;

      try {
        await this.connection.invoke('StartStreaming', this.streamingSessionId);
        this.canSendAudio = true;
      } catch (err) {
        this.canSendAudio = false;
        console.error('[RecitationHub] StartStreaming after reconnect failed', err);
        this.ngZone.run(() => {
          this.asrErrorSubject.next('انقطع الاتصال. تعذر استئناف بث الصوت.');
        });
      }
    });

    this.connection.onclose(() => {
      this.stateSubject.next('disconnected');
      this.canSendAudio = false;
      this.streamingSessionId = null;
    });

    try {
      await this.connection.start();
      this.stateSubject.next('connected');
    } catch (err) {
      this.stateSubject.next('disconnected');
      this.connection = null;
      this.canSendAudio = false;
      throw err;
    }
  }

  /**
   * Begin accepting audio for this session.
   * Must be called after connect(), and again after every reconnect.
   * Do not send audio before this succeeds.
   */
  async startStreaming(sessionId: string): Promise<void> {
    if (!sessionId) {
      throw new Error('sessionId is required for StartStreaming');
    }
    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
      throw new Error('SignalR hub is not connected. Call connect() before StartStreaming.');
    }

    this.canSendAudio = false;
    await this.connection.invoke('StartStreaming', sessionId);
    this.streamingSessionId = sessionId;
    this.canSendAudio = true;
  }

  /**
   * Fire-and-forget SendAudioChunk for ASP `SendAudioChunk(float[] samples)`.
   *
   * Pipeline keeps Float32Array; JSON hub protocol cannot bind TypedArray objects
   * to float[], so we send a plain number[] copy (still float samples, never bytes).
   * Uses hub.send (non-blocking) — do not await per chunk.
   */
  sendAudioChunk(samples: Float32Array | number[]): boolean {
    if (!this.canSendAudio) return false;
    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
      return false;
    }

    const float32 =
      samples instanceof Float32Array ? samples : Float32Array.from(samples);

    if (!float32.length) return false;
    if (float32.length > 32768) {
      console.warn('[RecitationHub] dropping oversized Float32 chunk', float32.length);
      return false;
    }

    try {
      // Plain number[] so ASP binds to float[] under JSON protocol
      const payload = Array.from(float32);

      if (!environment.production) {
        console.log(
          `[RecitationHub] sending chunk ${payload.length} Float32Array → number[]`,
        );
      }

      void this.connection.send('SendAudioChunk', payload).catch((err) => {
        console.error('[RecitationHub] SendAudioChunk failed', err);
      });
      return true;
    } catch (err) {
      console.error('[RecitationHub] SendAudioChunk failed', err);
      return false;
    }
  }

  async stopStreaming(): Promise<void> {
    this.canSendAudio = false;

    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
      this.streamingSessionId = null;
      return;
    }

    try {
      await this.connection.invoke('StopStreaming');
    } catch (err) {
      console.warn('[RecitationHub] StopStreaming failed', err);
    } finally {
      this.streamingSessionId = null;
    }
  }

  async disconnect(): Promise<void> {
    this.canSendAudio = false;
    const conn = this.connection;
    this.connection = null;
    this.streamingSessionId = null;

    if (!conn) {
      this.stateSubject.next('disconnected');
      return;
    }

    try {
      await conn.stop();
    } catch (err) {
      console.warn('[RecitationHub] disconnect failed', err);
    } finally {
      this.stateSubject.next('disconnected');
    }
  }

  private bindServerEvents(connection: signalR.HubConnection): void {
    connection.on('PartialTranscript', (text: string) => {
      this.ngZone.run(() => this.partialTranscriptSubject.next(text ?? ''));
    });

    connection.on('FinalTranscript', (text: string) => {
      this.ngZone.run(() => this.finalTranscriptSubject.next(text ?? ''));
    });

    connection.on('AsrError', (message: string) => {
      this.ngZone.run(() => this.asrErrorSubject.next(message || 'خطأ في التعرف على الصوت'));
    });

    connection.on('AsrSessionEnd', () => {
      this.ngZone.run(() => this.asrSessionEndSubject.next());
    });
  }
}
