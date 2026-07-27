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
  private joinedSessionId: string | null = null;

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

  get currentSessionId(): string | null {
    return this.joinedSessionId;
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
      // Re-join group after reconnect if we had a session
      if (this.joinedSessionId) {
        try {
          await this.connection?.invoke('JoinSession', this.joinedSessionId);
        } catch (err) {
          console.error('[RecitationHub] re-join failed', err);
        }
      }
    });
    this.connection.onclose(() => {
      this.stateSubject.next('disconnected');
      this.joinedSessionId = null;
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

  async joinSession(sessionId: string): Promise<void> {
    if (!sessionId) {
      throw new Error('sessionId is required for JoinSession');
    }
    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
      throw new Error('SignalR hub is not connected. Call connect() before JoinSession.');
    }

    await this.connection.invoke('JoinSession', sessionId);
    this.joinedSessionId = sessionId;
  }

  async leaveSession(sessionId?: string | null): Promise<void> {
    const id = sessionId ?? this.joinedSessionId;
    if (!id || !this.connection) {
      this.joinedSessionId = null;
      return;
    }

    if (this.connection.state === signalR.HubConnectionState.Connected) {
      try {
        await this.connection.invoke('LeaveSession', id);
      } catch (err) {
        console.warn('[RecitationHub] LeaveSession failed', err);
      }
    }

    if (this.joinedSessionId === id) {
      this.joinedSessionId = null;
    }
  }

  async disconnect(): Promise<void> {
    const conn = this.connection;
    this.connection = null;
    this.joinedSessionId = null;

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
