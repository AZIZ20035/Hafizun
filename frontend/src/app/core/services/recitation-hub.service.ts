import { Injectable, inject } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { BehaviorSubject } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TokenService } from '@core/services/token.service';

export type HubConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

@Injectable({
  providedIn: 'root',
})
export class RecitationHubService {
  private readonly tokenService = inject(TokenService);
  private connection: signalR.HubConnection | null = null;

  /** Session ID that was passed to StartStreaming (null when not streaming). */
  private streamingSessionId: string | null = null;

  private readonly stateSubject = new BehaviorSubject<HubConnectionState>('disconnected');
  readonly state$ = this.stateSubject.asObservable();

  /** Hub base is API host without trailing `/api`. */
  private get hubUrl(): string {
    const apiBase = environment.apiUrl.replace(/\/api\/?$/, '');
    return `${apiBase}/hubs/recitation`;
  }

  get isConnected(): boolean {
    return this.connection?.state === signalR.HubConnectionState.Connected;
  }

  /** True between a successful StartStreaming and StopStreaming. */
  get isStreaming(): boolean {
    return this.streamingSessionId !== null;
  }

  /**
   * Connect to `/hubs/recitation`.
   * Token is optional today (hub has no [Authorize]) but accessTokenFactory
   * is ready for when JWT is required via the SignalR access_token query.
   */
  async connect(accessToken?: string | null): Promise<void> {
    if (this.connection?.state === signalR.HubConnectionState.Connected) {
      return;
    }

    if (this.connection) {
      await this.disconnect();
    }

    this.stateSubject.next('connecting');

    const token =
      accessToken ?? this.tokenService.getAccessToken() ?? undefined;

    this.connection = new signalR.HubConnectionBuilder()
      .withUrl(this.hubUrl, {
        accessTokenFactory: token ? () => token : undefined,
        // Negotiate over HTTP; transport falls back as needed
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

    this.connection.onreconnecting(() => this.stateSubject.next('reconnecting'));
    this.connection.onreconnected(async () => {
      this.stateSubject.next('connected');
      // Resume streaming after reconnect if it was active
      if (this.streamingSessionId) {
        try {
          await this.connection?.invoke('StartStreaming', this.streamingSessionId);
        } catch (err) {
          console.error('[RecitationHub] re-start streaming failed', err);
        }
      }
    });
    this.connection.onclose(() => {
      this.stateSubject.next('disconnected');
      this.streamingSessionId = null;
    });

    // No server→client transcript events yet — hooks reserved for next backend phase.
    // this.connection.on('PartialTranscript', ...)
    // this.connection.on('FinalTranscript', ...)

    try {
      await this.connection.start();
      this.stateSubject.next('connected');
    } catch (err) {
      this.stateSubject.next('disconnected');
      this.connection = null;
      throw err;
    }
  }

  // ─── Streaming Methods ──────────────────────────────────────────────────

  /**
   * Tell the backend to begin accepting audio chunks for the given session.
   * Must be called after connect().
   */
  async startStreaming(sessionId: string): Promise<void> {
    if (!sessionId) {
      throw new Error('sessionId is required for StartStreaming');
    }
    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
      throw new Error('SignalR hub is not connected. Call connect() before StartStreaming.');
    }

    await this.connection.invoke('StartStreaming', sessionId);
    this.streamingSessionId = sessionId;
  }

  /**
   * Send a single audio chunk to the backend.
   * Uses `.send()` (fire-and-forget, no server ack) for performance —
   * chunks arrive every ~200 ms and we don't want to wait for a response.
   */
  async sendAudioChunk(audio: Uint8Array): Promise<void> {
    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
      return; // Silently drop if disconnected — reconnect handler will resume
    }

    try {
      const base64Audio = this.uint8ToBase64(audio);
      await this.connection.send('SendAudioChunk', base64Audio);
    } catch (err) {
      console.warn('[RecitationHub] sendAudioChunk failed', err);
    }
  }

  private uint8ToBase64(bytes: Uint8Array): string {
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  }

  /**
   * Tell the backend to stop accepting audio chunks.
   */
  async stopStreaming(): Promise<void> {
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
}
