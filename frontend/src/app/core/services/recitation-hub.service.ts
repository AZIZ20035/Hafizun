import { Injectable, inject, NgZone } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { BehaviorSubject, Subject } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TokenService } from '@core/services/token.service';

export type HubConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

/** Note from Word Evaluation Engine (v1). */
export interface WordEvaluationNote {
  type: string;
  message: string;
}

/**
 * Backend WordEvaluation.status enum (numbers over the wire).
 * 0 Hidden | 1 Correct | 2 Wrong | 3 Missing | 4 Extra
 */
export const WordEvalStatus = {
  Hidden: 0,
  Correct: 1,
  Wrong: 2,
  Missing: 3,
  Extra: 4,
} as const;

/**
 * Per-word result from `WordEvaluationResult`.
 * `wordIndex` is the session GlobalIndex in expected words.
 */
export interface WordEvaluation {
  wordIndex: number;
  expectedWord: string;
  spokenWord: string;
  /** Enum number (preferred) or legacy string name. */
  status: number | string;
  notes: WordEvaluationNote[];
  /** Ready-made UI string (tooltip / toast). Prefer over rebuilding from notes. */
  message: string;
  /** Monotonic paint/animation order across the session. */
  sequence: number;
}

/** Incremental ASR — word inside PartialTranscript.words */
export interface AsrPartialWord {
  text: string;
  state: 'stable' | 'partial' | string;
}

/** Incremental ASR — PartialTranscript payload (object, not string). */
export interface PartialTranscriptPayload {
  text: string;
  stable: string;
  hypothesis: string;
  words: AsrPartialWord[];
  held?: boolean;
  streaming?: boolean;
}

/** Incremental ASR — StableTranscript payload. */
export interface StableTranscriptPayload {
  text: string;
  newText: string;
  incremental: boolean;
  reason: string;
  /** Optional locked words in this stable update (safe to ignore). */
  chunkWords?: string[];
}

/** Incremental ASR — FinalTranscript payload (object, not string). */
export interface FinalTranscriptPayload {
  text: string;
  stableText: string;
  reason: string;
  incremental: boolean;
  utteranceComplete: boolean;
  /** true = one locked word mid-ayah (caption only — never color). */
  isWordFinal: boolean;
  /** Optional ASR lock index (caption meta only — not mushaf cursor). */
  wordIndex?: number | null;
  /** Phrase-chunk flag or text (safe to ignore). */
  chunk?: boolean | string;
  /** Repeated lock (safe to ignore). */
  repeat?: boolean;
  /**
   * Optional alignment metadata — only on some complete finals.
   * Often omitted (not null); never assume present.
   */
  quranAligned?: boolean;
  surah?: number;
  ayah?: number;
  surahName?: string;
  matchScore?: number;
  canonicalAyah?: string;
  coverage?: number;
}

/** Voice-activity event from ASR pipeline (caption UX only). */
export interface VadEventPayload {
  event: 'speech_start' | 'speech_end' | 'hangover' | string;
}

/** One SignalR server→client event for DEV logging. */
export interface SignalRDevLogEntry {
  id: number;
  at: string;
  event: string;
  /** Pretty JSON of the raw ASP.NET payload */
  rawJson: string;
  summary: string;
}

function asRecord(payload: unknown): Record<string, unknown> {
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    return payload as Record<string, unknown>;
  }
  return {};
}

function pickStr(obj: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (v != null && String(v).length) return String(v);
  }
  return '';
}

function pickBool(obj: Record<string, unknown>, ...keys: string[]): boolean {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'boolean') return v;
    if (v === 'true' || v === 1 || v === '1') return true;
    if (v === 'false' || v === 0 || v === '0') return false;
  }
  return false;
}

/** Normalize PartialTranscript object (also accepts legacy string). */
export function normalizePartialTranscript(payload: unknown): PartialTranscriptPayload {
  if (typeof payload === 'string') {
    return { text: payload, stable: '', hypothesis: payload, words: [] };
  }
  const o = asRecord(payload);
  const wordsRaw = (o['words'] ?? o['Words']) as unknown;
  const wordsArr = Array.isArray(wordsRaw) ? wordsRaw : [];
  const words = wordsArr.map((w: Record<string, unknown>) => ({
    text: String(w?.['text'] ?? w?.['Text'] ?? ''),
    state: String(w?.['state'] ?? w?.['State'] ?? 'partial'),
  }));
  const stable = pickStr(o, 'stable', 'Stable');
  const hypothesis = pickStr(o, 'hypothesis', 'Hypothesis');
  const fromWords = words
    .map((w) => w.text.trim())
    .filter(Boolean)
    .join(' ');
  // Prefer full caption text; fall back when backends only send hypothesis/words
  const text =
    pickStr(o, 'text', 'Text') || hypothesis || stable || fromWords;
  return {
    text,
    stable,
    hypothesis,
    words,
    held: (() => {
      if (!('held' in o) && !('Held' in o)) return undefined;
      return pickBool(o, 'held', 'Held');
    })(),
    streaming: (() => {
      if (!('streaming' in o) && !('Streaming' in o)) return undefined;
      return pickBool(o, 'streaming', 'Streaming');
    })(),
  };
}

export function normalizeStableTranscript(payload: unknown): StableTranscriptPayload {
  if (typeof payload === 'string') {
    return { text: payload, newText: '', incremental: true, reason: '' };
  }
  const o = asRecord(payload);
  const chunkRaw = (o['chunkWords'] ?? o['ChunkWords']) as unknown;
  const chunkWords = Array.isArray(chunkRaw)
    ? chunkRaw.map((w) => String(w ?? '').trim()).filter(Boolean)
    : undefined;
  return {
    text: pickStr(o, 'text', 'Text'),
    newText: pickStr(o, 'newText', 'NewText'),
    incremental: Object.prototype.hasOwnProperty.call(o, 'incremental')
      || Object.prototype.hasOwnProperty.call(o, 'Incremental')
      ? pickBool(o, 'incremental', 'Incremental')
      : true,
    reason: pickStr(o, 'reason', 'Reason'),
    chunkWords,
  };
}

export function normalizeFinalTranscript(payload: unknown): FinalTranscriptPayload {
  if (typeof payload === 'string') {
    // Legacy string Final — treat as finished utterance for back-compat only
    return {
      text: payload,
      stableText: payload,
      reason: '',
      incremental: false,
      utteranceComplete: true,
      isWordFinal: false,
    };
  }
  const o = asRecord(payload);
  const text = pickStr(o, 'text', 'Text');
  // Keep stableText distinct from text — word-final may send only the latest word in text
  const stableText = pickStr(o, 'stableText', 'StableText');
  const wordIndexRaw = o['wordIndex'] ?? o['WordIndex'];
  const wordIndexNum =
    wordIndexRaw === null || wordIndexRaw === undefined || wordIndexRaw === ''
      ? NaN
      : Number(wordIndexRaw);

  const optionalNum = (...keys: string[]): number | undefined => {
    for (const k of keys) {
      if (!(k in o) || o[k] === null || o[k] === undefined || o[k] === '') continue;
      const n = Number(o[k]);
      if (Number.isFinite(n)) return n;
    }
    return undefined;
  };

  return {
    text,
    stableText,
    reason: pickStr(o, 'reason', 'Reason'),
    incremental: pickBool(o, 'incremental', 'Incremental'),
    utteranceComplete: pickBool(o, 'utteranceComplete', 'UtteranceComplete'),
    isWordFinal: pickBool(o, 'isWordFinal', 'IsWordFinal'),
    wordIndex: Number.isFinite(wordIndexNum) ? wordIndexNum : undefined,
    chunk: (() => {
      if (!('chunk' in o) && !('Chunk' in o)) return undefined;
      const v = o['chunk'] ?? o['Chunk'];
      if (typeof v === 'boolean') return v;
      if (typeof v === 'string' && v.length) return v;
      return pickBool(o, 'chunk', 'Chunk');
    })(),
    repeat: (() => {
      if (!('repeat' in o) && !('Repeat' in o)) return undefined;
      return pickBool(o, 'repeat', 'Repeat');
    })(),
    quranAligned: (() => {
      if (!('quranAligned' in o) && !('QuranAligned' in o)) return undefined;
      return pickBool(o, 'quranAligned', 'QuranAligned');
    })(),
    surah: optionalNum('surah', 'Surah'),
    ayah: optionalNum('ayah', 'Ayah'),
    surahName: pickStr(o, 'surahName', 'SurahName') || undefined,
    matchScore: optionalNum('matchScore', 'MatchScore'),
    canonicalAyah: pickStr(o, 'canonicalAyah', 'CanonicalAyah') || undefined,
    coverage: optionalNum('coverage', 'Coverage'),
  };
}

export function normalizeVadEvent(payload: unknown): VadEventPayload {
  if (typeof payload === 'string') {
    return { event: payload };
  }
  const o = asRecord(payload);
  const event = pickStr(o, 'event', 'Event', 'type', 'Type') || 'unknown';
  return { event };
}

/** @deprecated Live caption now replaces from PartialTranscript.text (no append/diff). */
export function computeLiveTail(hypothesis: string, locked: string): string {
  const h = (hypothesis ?? '').trim();
  return h;
}

/** Normalize camelCase or PascalCase payloads from SignalR JSON. */
export function normalizeWordEvaluations(payload: unknown): WordEvaluation[] {
  let raw: unknown = payload;

  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return [];
    }
  }

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const nested =
      obj['evaluations'] ??
      obj['Evaluations'] ??
      obj['results'] ??
      obj['Results'] ??
      obj['items'] ??
      obj['Items'] ??
      obj['data'] ??
      obj['Data'];
    if (Array.isArray(nested)) {
      raw = nested;
    } else if (
      'wordIndex' in obj ||
      'WordIndex' in obj ||
      'status' in obj ||
      'Status' in obj ||
      'expectedWord' in obj ||
      'ExpectedWord' in obj
    ) {
      // Single evaluation object (not wrapped in an array)
      raw = [obj];
    } else {
      // Do NOT pick notes[] — that is not the evaluations list
      raw = [];
    }
  }

  const arr = Array.isArray(raw) ? raw : [];
  return arr
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item: Record<string, unknown>) => {
      const rawNotes = (item['notes'] ?? item['Notes']) as unknown;
      const notesArr = Array.isArray(rawNotes) ? rawNotes : [];
      const statusRaw = item['status'] ?? item['Status'];
      // Keep number when BE sends enum int; otherwise keep string name
      const status =
        typeof statusRaw === 'number'
          ? statusRaw
          : statusRaw === null || statusRaw === undefined
            ? ''
            : Number.isFinite(Number(statusRaw)) && String(statusRaw).trim() !== ''
              ? Number(statusRaw)
              : String(statusRaw);

      const notes = notesArr.map((n: Record<string, unknown>) => ({
        type: String(n?.['type'] ?? n?.['Type'] ?? ''),
        message: String(n?.['message'] ?? n?.['Message'] ?? ''),
      }));

      const messageRaw = pickStr(item, 'message', 'Message');
      const sequenceRaw = Number(item['sequence'] ?? item['Sequence']);

      return {
        wordIndex: Number(item['wordIndex'] ?? item['WordIndex'] ?? -1),
        expectedWord: String(item['expectedWord'] ?? item['ExpectedWord'] ?? ''),
        spokenWord: String(item['spokenWord'] ?? item['SpokenWord'] ?? ''),
        status,
        notes,
        // Prefer BE message; fall back to first note / empty
        message: messageRaw || notes[0]?.message || '',
        sequence: Number.isFinite(sequenceRaw) ? sequenceRaw : 0,
      };
    });
}

/**
 * SignalR client for `/hubs/recitation`.
 *
 * Required order:
 * connect (JWT) → StartStreaming(sessionId) → SendAudioChunk… → StopStreaming (pause/stop)
 * Leave page: EndStreaming → disconnect (backend also closes ASR on disconnect).
 * After auto-reconnect → StartStreaming(sessionId) again before sending audio.
 */
@Injectable({
  providedIn: 'root',
})
export class RecitationHubService {
  private readonly tokenService = inject(TokenService);
  private readonly ngZone = inject(NgZone);

  private connection: signalR.HubConnection | null = null;

  /** Session id passed to StartStreaming (kept across reconnects / pause). */
  private streamingSessionId: string | null = null;

  /** False until StartStreaming succeeds; cleared while reconnecting. */
  private canSendAudio = false;

  /**
   * True only while an ASR take is active (after StartStreaming, before Stop/End).
   * Prevents auto StartStreaming on reconnect while the user is paused.
   */
  private wantsStreaming = false;

  private readonly stateSubject = new BehaviorSubject<HubConnectionState>('disconnected');
  readonly state$ = this.stateSubject.asObservable();

  private readonly partialTranscriptSubject = new Subject<PartialTranscriptPayload>();
  readonly partialTranscript$ = this.partialTranscriptSubject.asObservable();

  private readonly stableTranscriptSubject = new Subject<StableTranscriptPayload>();
  readonly stableTranscript$ = this.stableTranscriptSubject.asObservable();

  private readonly finalTranscriptSubject = new Subject<FinalTranscriptPayload>();
  readonly finalTranscript$ = this.finalTranscriptSubject.asObservable();

  private readonly utteranceCompleteSubject = new Subject<FinalTranscriptPayload>();
  readonly utteranceComplete$ = this.utteranceCompleteSubject.asObservable();

  private readonly vadEventSubject = new Subject<VadEventPayload>();
  readonly vadEvent$ = this.vadEventSubject.asObservable();

  private readonly wordEvaluationSubject = new Subject<WordEvaluation[]>();
  /** Word Evaluation Engine — only source for mushaf colors / cursor / notes. */
  readonly wordEvaluationResult$ = this.wordEvaluationSubject.asObservable();

  private readonly provisionalEvaluationSubject = new Subject<WordEvaluation[]>();
  readonly provisionalEvaluationResult$ = this.provisionalEvaluationSubject.asObservable();

  private readonly asrErrorSubject = new Subject<string>();
  readonly asrError$ = this.asrErrorSubject.asObservable();

  private readonly asrSessionEndSubject = new Subject<void>();
  readonly asrSessionEnd$ = this.asrSessionEndSubject.asObservable();

  /** DEV: ring buffer of raw SignalR server→client payloads (comparison debugging). */
  private readonly signalrLogSubject = new BehaviorSubject<SignalRDevLogEntry[]>([]);
  readonly signalrDevLog$ = this.signalrLogSubject.asObservable();
  private static readonly DEV_LOG_LIMIT = 80;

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
      // Only re-open ASR if we were actively streaming (not paused via StopStreaming)
      if (!this.streamingSessionId || !this.connection || !this.wantsStreaming) {
        this.canSendAudio = false;
        return;
      }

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
      // Keep streamingSessionId so session service can recover / show reconnect UI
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
   * Must be called after connect(), and again after every reconnect / resume.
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
    this.wantsStreaming = true;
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

  /**
   * User Stop / pause — ASR stops; socket stays open.
   * Backend should emit UtteranceComplete after this.
   * Keeps streamingSessionId so StartStreaming can resume the same take.
   */
  async stopStreaming(): Promise<void> {
    this.canSendAudio = false;
    this.wantsStreaming = false;

    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
      return;
    }

    try {
      await this.connection.invoke('StopStreaming');
    } catch (err) {
      console.warn('[RecitationHub] StopStreaming failed', err);
    }
  }

  /**
   * Leave page / close ASR pipeline. Socket may stay until disconnect().
   * On hub disconnect, backend also closes ASR.
   */
  async endStreaming(): Promise<void> {
    this.canSendAudio = false;
    this.wantsStreaming = false;

    if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
      this.streamingSessionId = null;
      return;
    }

    try {
      await this.connection.invoke('EndStreaming');
    } catch (err) {
      console.warn('[RecitationHub] EndStreaming failed', err);
    } finally {
      this.streamingSessionId = null;
    }
  }

  async disconnect(): Promise<void> {
    this.canSendAudio = false;
    this.wantsStreaming = false;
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
    // Incremental ASR — Partial/Stable/Final are objects (never color mushaf from these)
    connection.on('PartialTranscript', (payload: unknown) => {
      const p = normalizePartialTranscript(payload);
      this.ngZone.run(() => this.partialTranscriptSubject.next(p));
    });

    connection.on('StableTranscript', (payload: unknown) => {
      const s = normalizeStableTranscript(payload);
      this.pushDevLog('StableTranscript', payload);
      this.ngZone.run(() => this.stableTranscriptSubject.next(s));
    });

    connection.on('VadEvent', (payload: unknown) => {
      const v = normalizeVadEvent(payload);
      if (!environment.production) {
        console.log('VAD', v);
      }
      this.pushDevLog('VadEvent', payload);
      this.ngZone.run(() => this.vadEventSubject.next(v));
    });

    connection.on('FinalTranscript', (payload: unknown) => {
      const f = normalizeFinalTranscript(payload);
      if (!environment.production) {
        console.log('FINAL', f);
      }
      this.pushDevLog('FinalTranscript', payload);
      this.ngZone.run(() => {
        this.finalTranscriptSubject.next(f);
        // May also arrive as dedicated UtteranceComplete — session dedupes
        if (f.utteranceComplete) {
          this.utteranceCompleteSubject.next(f);
        }
      });
    });

    connection.on('UtteranceComplete', (payload: unknown) => {
      const f = normalizeFinalTranscript(payload);
      if (!environment.production) {
        console.log('UTTERANCE', f);
      }
      this.pushDevLog('UtteranceComplete', payload);
      this.ngZone.run(() => this.utteranceCompleteSubject.next(f));
    });

    const onWordEvaluation = (payload: unknown) => {
      const evaluations = normalizeWordEvaluations(payload);
      if (!environment.production) {
        console.log('EVAL', evaluations);
        if (!evaluations.length && payload != null) {
          console.warn('[RecitationHub] WordEvaluationResult normalized to []', payload);
        }
      }
      this.pushDevLog('WordEvaluationResult', payload, evaluations);
      this.ngZone.run(() => this.wordEvaluationSubject.next(evaluations));
    };
    connection.on('WordEvaluationResult', onWordEvaluation);
    connection.on('ReceiveWordEvaluationResult', onWordEvaluation);

    const onProvisionalEvaluation = (payload: unknown) => {
      const evaluations = normalizeWordEvaluations(payload);
      this.ngZone.run(() => this.provisionalEvaluationSubject.next(evaluations));
    };
    connection.on('ProvisionalEvaluationResult', onProvisionalEvaluation);

    connection.on('AsrError', (message: string) => {
      this.pushDevLog('AsrError', message ?? '');
      this.ngZone.run(() => this.asrErrorSubject.next(message || 'خطأ في التعرف على الصوت'));
    });

    connection.on('AsrSessionEnd', () => {
      this.pushDevLog('AsrSessionEnd', null);
      this.ngZone.run(() => this.asrSessionEndSubject.next());
    });
  }

  /** Clear DEV SignalR log (e.g. on new session). */
  clearDevLog(): void {
    this.signalrLogSubject.next([]);
  }

  /** Plain copyable dump of all logged SignalR events. */
  getDevLogText(): string {
    return this.signalrLogSubject.value
      .slice()
      .reverse()
      .map((e) => `[${e.at}] ${e.event}\n${e.rawJson}`)
      .join('\n\n---\n\n');
  }

  private pushDevLog(
    event: string,
    raw: unknown,
    _normalized?: WordEvaluation[],
  ): void {
    if (environment.production) return;

    let rawJson = '';
    try {
      rawJson = typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2);
    } catch {
      rawJson = String(raw);
    }

    const entry: SignalRDevLogEntry = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      at: new Date().toLocaleTimeString('en-GB', { hour12: false }),
      event,
      rawJson: rawJson || '(empty)',
      summary: '',
    };

    const prev = this.signalrLogSubject.value;
    const next = [entry, ...prev].slice(0, RecitationHubService.DEV_LOG_LIMIT);
    this.signalrLogSubject.next(next);
  }
}
