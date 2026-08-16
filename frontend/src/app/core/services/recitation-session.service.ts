import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, Subscription, firstValueFrom } from 'rxjs';
import { QuranAyahData, QuranDataService, QuranWordToken } from './quran-data.service';
import { RecitationApiError, RecitationApiService, LiveSessionEndSummaryDto, SurahRange, SessionWord } from './recitation-api.service';
import { RecitationAudioService } from './recitation-audio.service';
import {
  RecitationHubService,
  WordEvaluation,
  WordEvaluationNote,
  FinalTranscriptPayload,
} from './recitation-hub.service';
import { TokenService } from './token.service';
import { ToastService } from './toast.service';
import { environment } from '../../../environments/environment';

export type SessionMode = 'free' | 'test' | 'revision';

export type WordStatus = 'pending' | 'current' | 'correct' | 'wrong' | 'missing' | 'extra' | 'provisional';

export interface EvaluatedWord {
  token: QuranWordToken;
  status: WordStatus;
  userSpokenText?: string;
  expectedWord?: string;
  notes?: WordEvaluationNote[];
  /** Ready-made BE UI string (tooltip / toast). Prefer over rebuilding from notes. */
  uiMessage?: string;
  /** BE paint/animation order (monotonic per session). */
  sequence?: number;
  /** backend = WordEvaluationResult only (never from Partial/Final) */
  source?: 'backend';
  /** Extra (4) spoken token — badge only; never replaces Correct/Wrong/Missing color */
  hasExtra?: boolean;
}

export interface SessionConfig {
  surahId: number;
  startAyah: number;
  endAyah: number;
  mode: SessionMode;
  showText: boolean;
  isLiveTask?: boolean;
  taskId?: string;
  taskType?: string;
  /** For live tasks spanning multiple surahs — exact ranges from backend */
  surahRanges?: SurahRange[];
  /** Display names of surahs included in this task */
  taskSurahNames?: string[];
}

export interface SessionSummaryStats {
  surahNameArabic: string;
  surahId: number;
  startAyah: number;
  endAyah: number;
  totalWords: number;
  correctCount: number;
  wrongCount: number;
  missingCount: number;
  extraCount: number;
  accuracyScore: number;
  durationSeconds: number;
  surahRanges?: SurahRange[];
  isMultiSurah?: boolean;
  surahDisplayLabel?: string;
}

@Injectable({
  providedIn: 'root',
})
export class RecitationSessionService {
  private readonly quranDataService = inject(QuranDataService);
  private readonly recitationApi = inject(RecitationApiService);
  private readonly recitationAudio = inject(RecitationAudioService);
  private readonly recitationHub = inject(RecitationHubService);
  private readonly tokenService = inject(TokenService);
  private readonly toast = inject(ToastService);

  private activeConfigSubject = new BehaviorSubject<SessionConfig | null>(null);
  activeConfig$: Observable<SessionConfig | null> = this.activeConfigSubject.asObservable();

  /** Last completed session summary stats for Screen 24 */
  lastCompletedSummary: SessionSummaryStats | null = null;
  /** Session configuration of the last completed session */
  lastCompletedConfig: SessionConfig | null = null;
  /** Full backend DTO from the live session end endpoint */
  lastLiveEndSummary: LiveSessionEndSummaryDto | null = null;
  /** Evaluated words from last session */
  lastEvaluatedWords: EvaluatedWord[] = [];

  get activeConfig(): SessionConfig | null {
    return this.activeConfigSubject.value;
  }

  set activeConfig(config: SessionConfig | null) {
    this.activeConfigSubject.next(config);
  }

  private ayahsSubject = new BehaviorSubject<QuranAyahData[]>([]);
  ayahs$: Observable<QuranAyahData[]> = this.ayahsSubject.asObservable();

  private evaluatedWordsSubject = new BehaviorSubject<EvaluatedWord[]>([]);
  evaluatedWords$: Observable<EvaluatedWord[]> = this.evaluatedWordsSubject.asObservable();

  private currentIndexSubject = new BehaviorSubject<number>(0);
  currentIndex$: Observable<number> = this.currentIndexSubject.asObservable();

  private isLiveSubject = new BehaviorSubject<boolean>(false);
  isLive$: Observable<boolean> = this.isLiveSubject.asObservable();

  private isPausedSubject = new BehaviorSubject<boolean>(false);
  isPaused$: Observable<boolean> = this.isPausedSubject.asObservable();

  private isCompletedSubject = new BehaviorSubject<boolean>(false);
  isCompleted$: Observable<boolean> = this.isCompletedSubject.asObservable();

  private elapsedTimeSubject = new BehaviorSubject<number>(0);
  elapsedTime$: Observable<number> = this.elapsedTimeSubject.asObservable();

  private liveTranscriptSubject = new BehaviorSubject<string>('');
  /** Combined locked + live tail for legacy subscribers */
  liveTranscript$: Observable<string> = this.liveTranscriptSubject.asObservable();

  /**
   * Monotonic locked caption within one utterance.
   * From Partial.stable / StableTranscript.text / Final.stableText
   */
  private lockedTextSubject = new BehaviorSubject<string>('');
  lockedText$: Observable<string> = this.lockedTextSubject.asObservable();

  /**
   * Live hypothesis tail (partial words only).
   * Cleared on utterance complete / AsrSessionEnd.
   * Never drives word colors/cursor.
   */
  private liveTailSubject = new BehaviorSubject<string>('');
  liveTail$: Observable<string> = this.liveTailSubject.asObservable();

  /** @deprecated Prefer lockedText$ — last locked / finished caption snapshot */
  private lastFinalCaptionSubject = new BehaviorSubject<string>('');
  lastFinalCaption$: Observable<string> = this.lastFinalCaptionSubject.asObservable();

  /** @deprecated Prefer liveTail$ — alias for existing UI bindings */
  livePartial$: Observable<string> = this.liveTailSubject.asObservable();

  /** Finished ayah/utterance lines (only on UtteranceComplete). */
  private committedTextSubject = new BehaviorSubject<string>('');
  committedText$: Observable<string> = this.committedTextSubject.asObservable();

  /** True while backend VAD reports speech_start (until speech_end). */
  private isSpeakingSubject = new BehaviorSubject<boolean>(false);
  isSpeaking$: Observable<boolean> = this.isSpeakingSubject.asObservable();

  /** Optional UX after VAD speech_end (segment may still be scoring). */
  private isEndingSpeechSubject = new BehaviorSubject<boolean>(false);
  isEndingSpeech$: Observable<boolean> = this.isEndingSpeechSubject.asObservable();

  /** Last mid-ayah locked spoken word from FinalTranscript.text (caption only). */
  private lastLockedWordSubject = new BehaviorSubject<string>('');
  lastLockedWord$: Observable<string> = this.lastLockedWordSubject.asObservable();

  /** Last completed utterance alignment metadata (if BE sent it). */
  private lastUtteranceMetaSubject = new BehaviorSubject<{
    surah?: number;
    ayah?: number;
    surahName?: string;
    matchScore?: number;
    quranAligned?: boolean;
  } | null>(null);
  lastUtteranceMeta$ = this.lastUtteranceMetaSubject.asObservable();

  private backendSessionIdSubject = new BehaviorSubject<string | null>(null);
  backendSessionId$: Observable<string | null> = this.backendSessionIdSubject.asObservable();

  private timerInterval: ReturnType<typeof setInterval> | null = null;
  private simulationInterval: ReturnType<typeof setInterval> | null = null;
  private teardownInFlight: Promise<any> | null = null;
  /** Dedupe Final(utteranceComplete) + UtteranceComplete within a short window. */
  private lastUtteranceCompleteKey = '';
  private lastUtteranceCompleteAt = 0;

  // ─── Audio Streaming State ──────────────────────────────────────────

  /** Subscription to RecitationAudioService.pcmChunk$ that forwards chunks to SignalR. */
  private audioChunkSub: Subscription | null = null;
  private hubEventsSub: Subscription | null = null;

  private readonly isStreamingSubject = new BehaviorSubject<boolean>(false);
  /** True while audio chunks are being forwarded to the backend. */
  readonly isStreaming$: Observable<boolean> = this.isStreamingSubject.asObservable();

  private readonly chunksSentSubject = new BehaviorSubject<number>(0);
  /** Running count of audio chunks sent to the backend in the current session. */
  readonly chunksSent$: Observable<number> = this.chunksSentSubject.asObservable();

  get backendSessionId(): string | null {
    return this.backendSessionIdSubject.value;
  }

  /**
   * Required order:
   * 1) POST /api/recitation/session/start → sessionId
   * 2) SignalR connect (JWT)
   * 3) StartStreaming(sessionId)
   * 4) SendAudioChunk(Float32Array) via non-blocking send — never before step 3
   *    16 kHz mono float32 samples in [-1,1], chunks ~100–250 ms
   * 5) StopStreaming (pause/stop take) → UtteranceComplete saves/clears caption
   * 6) Leave page: EndStreaming → DELETE end → connection.stop()
   */
  async startLiveSession(config: SessionConfig): Promise<void> {
    this.stopSimulation();
    this.stopTimer();
    this.unbindHubEvents();

    // Tear down any previous backend session first
    await this.teardownBackendSession();

    this.activeConfigSubject.next(config);

    // Reset UI state early
    this.currentIndexSubject.next(0);
    this.isCompletedSubject.next(false);
    this.elapsedTimeSubject.next(0);
    this.liveTranscriptSubject.next('جاري بدء الجلسة والاتصال بالخادم...');
    this.lockedTextSubject.next('');
    this.liveTailSubject.next('');
    this.lastFinalCaptionSubject.next('');
    this.committedTextSubject.next('');
    this.isSpeakingSubject.next(false);
    this.isEndingSpeechSubject.next(false);
    this.lastLockedWordSubject.next('');
    this.lastUtteranceMetaSubject.next(null);

    try {
      let sessionId: string = '';

      if (config.isLiveTask && config.taskId && config.taskType) {
        // Live task: backend resolves pages → words internally
        const res = await this.recitationApi.startLiveTaskSession({
          taskId: config.taskId,
          taskType: config.taskType
        });
        sessionId = res.sessionId;

        // Backend returns exact surah/ayah ranges — load ayahs for each range
        const ranges = res.surahRanges || [];
        if (ranges.length > 0) {
          // Update config with backend-provided ranges (used by Tarteel intermission)
          config = { ...config, surahRanges: ranges, surahId: ranges[0].surahNumber, startAyah: ranges[0].startAyah, endAyah: ranges[ranges.length - 1].endAyah };
          this.activeConfigSubject.next(config);
        }

        if (res.words && res.words.length > 0) {
          this.hydrateMushafFromSessionWords(res.words);
        } else if (ranges.length > 0) {
          // Fallback to fetch by ranges if words weren't included (older backend compatibility)
          const allAyahs: QuranAyahData[] = [];
          for (const range of ranges) {
            const rangeAyahs = await firstValueFrom(
              this.quranDataService.getSurahAyahsFromApi(range.surahNumber, range.startAyah, range.endAyah),
            );
            allAyahs.push(...rangeAyahs);
          }
          this.hydrateMushafFromAyahs(allAyahs);
        } else {
          // Fallback: no ranges returned, load single surah
          const ayahsData = await firstValueFrom(
            this.quranDataService.getSurahAyahsFromApi(config.surahId, config.startAyah, config.endAyah),
          );
          this.hydrateMushafFromAyahs(ayahsData);
        }
      } else {
        // Non-live: start session first when possible so BE GlobalIndex is source of truth
        const res = await this.recitationApi.startSession({
          surahNumber: config.surahId,
          startAyah: config.startAyah,
          endAyah: config.endAyah,
        });
        sessionId = res.sessionId;

        if (res.words && res.words.length > 0) {
          this.hydrateMushafFromSessionWords(res.words);
        } else {
          const ayahsData = await firstValueFrom(
            this.quranDataService.getSurahAyahsFromApi(config.surahId, config.startAyah, config.endAyah),
          );
          this.hydrateMushafFromAyahs(ayahsData);
        }
      }

      this.backendSessionIdSubject.next(sessionId);

      const token = this.tokenService.getAccessToken();
      if (!token) {
        throw new RecitationApiError('يجب تسجيل الدخول قبل بدء جلسة التسميع.', 401, 401);
      }

      await this.recitationHub.connect(token);
      this.recitationHub.clearDevLog();
      this.bindHubEvents();

      // Must succeed before any SendAudioChunk
      await this.recitationHub.startStreaming(sessionId);
      this.startAudioChunkForwarding();

      this.isLiveSubject.next(true);
      this.isPausedSubject.next(false);
      this.liveTranscriptSubject.next('الجلسة متصلة — جاهز للتسميع');
      this.startTimer();
    } catch (err) {
      await this.teardownBackendSession(true);
      this.resetLocalSessionState();
      throw RecitationApiError.fromHttp(err);
    }
  }

  /** @deprecated Prefer startLiveSession — kept for local-only fallbacks */
  startSession(config: SessionConfig): void {
    void this.startLiveSession(config);
  }

  pauseSession(): void {
    if (!this.isLiveSubject.value) return;
    this.isPausedSubject.next(true);
    this.stopTimer();
    // Stop ASR take; socket stays open. Do NOT clear live caption — UtteranceComplete will.
    void this.recitationHub.stopStreaming().catch((err) => {
      console.warn('[RecitationSession] StopStreaming on pause failed', err);
    });
  }

  resumeSession(): void {
    if (!this.isLiveSubject.value) return;
    this.isPausedSubject.next(false);
    this.startTimer();
    // Do NOT clear live caption on resume / speech_start
    this.publishLiveCaption();
    const sessionId = this.backendSessionIdSubject.value;
    if (sessionId && this.recitationHub.isConnected) {
      void this.recitationHub.startStreaming(sessionId).catch((err) => {
        console.error('[RecitationSession] StartStreaming on resume failed', err);
        this.toast.error('تعذر استئناف بث الصوت. حاول مرة أخرى.', { durationMs: 4000 });
      });
    }
  }

  /** After backend AsrSessionEnd, re-open the ASR pipeline if session is still live. */
  private async rearmStreamingAfterAsrEnd(): Promise<void> {
    if (!this.isLiveSubject.value || this.isPausedSubject.value) return;
    const sessionId = this.backendSessionIdSubject.value;
    if (!sessionId || !this.recitationHub.isConnected) return;
    try {
      await this.recitationHub.startStreaming(sessionId);
      if (!environment.production) {
        console.info('[RecitationSession] StartStreaming re-armed after AsrSessionEnd');
      }
    } catch (err) {
      console.error('[RecitationSession] Failed to re-arm StartStreaming', err);
      this.toast.error('انتهى بث التعرف. حاول المتابعة أو أعد بدء الجلسة.', {
        durationMs: 4500,
      });
    }
  }

  /**
   * End local UI session and close backend resources:
   * EndStreaming → DELETE end → hub.stop()
   */
  async endLiveSession(): Promise<SessionSummaryStats> {
    this.stopTimer();
    this.stopSimulation();

    this.isLiveSubject.next(false);
    this.isPausedSubject.next(false);
    this.isCompletedSubject.next(true);

    this.lastCompletedConfig = this.activeConfigSubject.value;
    const stats = this.calculateSummaryStats();
    this.lastEvaluatedWords = [...this.evaluatedWordsSubject.value];
    const serverSummary = await this.teardownBackendSession();
    
    if (serverSummary) {
      this.lastLiveEndSummary = serverSummary;
      stats.accuracyScore = serverSummary.accuracyPercentage;
      stats.correctCount = serverSummary.correctWords;
      stats.totalWords = serverSummary.totalWords;
      stats.wrongCount = serverSummary.mistakeCount;
      stats.durationSeconds = serverSummary.durationSeconds;
    } else {
      this.lastLiveEndSummary = null;
    }

    this.lastCompletedSummary = stats;
    return stats;
  }

  endSession(): SessionSummaryStats {
    this.stopTimer();
    this.stopSimulation();
    this.isLiveSubject.next(false);
    this.isPausedSubject.next(false);
    this.isCompletedSubject.next(true);
    this.lastCompletedConfig = this.activeConfigSubject.value;
    const stats = this.calculateSummaryStats();
    this.lastEvaluatedWords = [...this.evaluatedWordsSubject.value];
    this.lastCompletedSummary = stats;
    void this.teardownBackendSession();
    return stats;
  }

  async abandonSession(): Promise<void> {
    this.stopTimer();
    this.stopSimulation();
    this.isLiveSubject.next(false);
    this.isPausedSubject.next(false);
    await this.teardownBackendSession(true);
    this.resetLocalSessionState();
  }

  toggleShowText(): void {
    const current = this.activeConfigSubject.value;
    if (current) {
      this.activeConfigSubject.next({
        ...current,
        showText: !current.showText,
      });
    }
  }

  private async teardownBackendSession(aborted: boolean = false): Promise<LiveSessionEndSummaryDto | null> {
    if (this.teardownInFlight) {
      return this.teardownInFlight;
    }

    this.teardownInFlight = (async () => {
      this.stopAudioChunkForwarding();
      this.unbindHubEvents();

      const sessionId = this.backendSessionIdSubject.value;
      let summaryResult: LiveSessionEndSummaryDto | null = null;

      try {
        await this.recitationHub.endStreaming();
      } catch (err) {
        console.warn('[RecitationSession] EndStreaming failed', err);
      }

      try {
        if (sessionId) {
          const config = this.activeConfigSubject.value;
          if (config?.isLiveTask) {
            summaryResult = await this.recitationApi.endLiveTaskSession(sessionId, aborted);
          } else {
            summaryResult = await this.recitationApi.endSession(sessionId, aborted);
          }
        }
      } catch (err) {
        console.warn('[RecitationSession] endSession REST failed', err);
      }

      try {
        await this.recitationHub.disconnect();
      } catch (err) {
        console.warn('[RecitationSession] hub disconnect failed', err);
      }

      this.backendSessionIdSubject.next(null);
      return summaryResult;
    })();

    try {
      return await this.teardownInFlight;
    } finally {
      this.teardownInFlight = null;
    }
  }

  private resetLocalSessionState(): void {
    this.activeConfigSubject.next(null);
    this.ayahsSubject.next([]);
    this.evaluatedWordsSubject.next([]);
    this.currentIndexSubject.next(0);
    this.isLiveSubject.next(false);
    this.isPausedSubject.next(false);
    this.isCompletedSubject.next(false);
    this.elapsedTimeSubject.next(0);
    this.liveTranscriptSubject.next('');
    this.lockedTextSubject.next('');
    this.liveTailSubject.next('');
    this.lastFinalCaptionSubject.next('');
    this.committedTextSubject.next('');
    this.isSpeakingSubject.next(false);
    this.isEndingSpeechSubject.next(false);
    this.lastLockedWordSubject.next('');
    this.lastUtteranceMetaSubject.next(null);
    this.backendSessionIdSubject.next(null);
    this.isStreamingSubject.next(false);
    this.chunksSentSubject.next(0);
    this.lastLiveEndSummary = null;
  }

  // ─── Audio Chunk Forwarding ──────────────────────────────────────────

  private bindHubEvents(): void {
    this.unbindHubEvents();
    this.hubEventsSub = new Subscription();

    // Caption pipeline: Partial.text REPLACES live caption (never append / never color)
    this.hubEventsSub.add(
      this.recitationHub.partialTranscript$.subscribe((p) => {
        const text = (p.text || '').trim();
        // Contract: held === true and/or empty text → keep last caption (do not flash blank)
        if (p.held === true || !text) {
          return;
        }
        // Replace live caption only — lockedCaption (Final.stableText) stays as fallback
        this.liveTailSubject.next(text);
        const stable = (p.stable || '').trim();
        if (stable) {
          this.lockedTextSubject.next(stable);
        }
        this.isEndingSpeechSubject.next(false);
        this.publishLiveCaption();
      }),
    );

    // StableTranscript — optional locked prefix preview (caption only)
    this.hubEventsSub.add(
      this.recitationHub.stableTranscript$.subscribe((s) => {
        const text = (s.text || '').trim();
        if (!text) return;
        this.lockedTextSubject.next(text);
        this.publishLiveCaption();
      }),
    );

    // VAD — mic / listening indicator only (never colors, never clears caption)
    this.hubEventsSub.add(
      this.recitationHub.vadEvent$.subscribe((v) => {
        this.handleVadEvent(v.event);
      }),
    );

    // Final: mid-ayah word lock meta OR finished flag — never color, never clear live caption
    this.hubEventsSub.add(
      this.recitationHub.finalTranscript$.subscribe((f) => {
        this.handleFinalTranscript(f);
      }),
    );

    // Save/clear live caption ONLY here (after StopStreaming → UtteranceComplete)
    this.hubEventsSub.add(
      this.recitationHub.utteranceComplete$.subscribe((f) => {
        this.handleUtteranceComplete(f);
      }),
    );

    this.hubEventsSub.add(
      this.recitationHub.asrError$.subscribe((message) => {
        const msg = message || 'خطأ في التعرف على الصوت';
        console.error('[ASR]', msg);
        this.toast.error(msg, { durationMs: 4500 });
      }),
    );

    this.hubEventsSub.add(
      this.recitationHub.asrSessionEnd$.subscribe(() => {
        this.isSpeakingSubject.next(false);
        this.isEndingSpeechSubject.next(false);
        // Do NOT clear live caption — only UtteranceComplete may save/clear it.
        // Pause intentionally StopStreaming; unexpected end while live → re-arm.
        if (!this.isPausedSubject.value) {
          void this.rearmStreamingAfterAsrEnd();
        }
      }),
    );

    // ONLY source of truth for mushaf word colors / notes / cursor
    this.hubEventsSub.add(
      this.recitationHub.wordEvaluationResult$.subscribe((evals) => {
        this.applyWordEvaluations(evals);
      }),
    );

    // ProvisionalEvaluationResult is optional soft-hint only — never paints mushaf (contract).
    this.hubEventsSub.add(
      this.recitationHub.provisionalEvaluationResult$.subscribe(() => {
        /* intentionally ignored for mushaf coloring */
      }),
    );
  }

  /**
   * VAD — mic UI only.
   * Do not reset mushaf colors / cursor. Do not clear locked caption.
   */
  private handleVadEvent(rawEvent: string): void {
    const ev = String(rawEvent || '').toLowerCase();
    if (ev.includes('hangover')) {
      return;
    }
    if (ev === 'speech_start' || ev === 'start') {
      this.isSpeakingSubject.next(true);
      this.isEndingSpeechSubject.next(false);
      return;
    }
    if (ev === 'speech_end' || ev === 'end') {
      this.isSpeakingSubject.next(false);
      this.isEndingSpeechSubject.next(true);
    }
  }

  /**
   * Caption meta only. Never colors mushaf. Never clears live caption.
   * Final.isWordFinal → lockedCaption = stableText (Python-aligned).
   */
  private handleFinalTranscript(f: FinalTranscriptPayload): void {
    if (f.isWordFinal) {
      const word = (f.text || '').trim();
      if (word) {
        this.lastLockedWordSubject.next(word);
      }
      const stable = (f.stableText || '').trim();
      if (stable) {
        this.lockedTextSubject.next(stable);
      }
      // Do NOT clear liveTail — Partial owns the live line until UtteranceComplete
      this.publishLiveCaption();
      return;
    }

    if (f.utteranceComplete) {
      // Dedicated UtteranceComplete handler also runs; keep caption until then
      return;
    }

    const stable = (f.stableText || '').trim();
    if (stable) {
      this.lockedTextSubject.next(stable);
    }
    this.publishLiveCaption();
  }

  private handleUtteranceComplete(f: FinalTranscriptPayload): void {
    const line = (
      this.liveTailSubject.value ||
      f.stableText ||
      f.text ||
      this.lockedTextSubject.value ||
      ''
    ).trim();
    const key = `${line}|${f.surah ?? ''}|${f.ayah ?? ''}`;
    const now = Date.now();
    // Final(utteranceComplete) + UtteranceComplete often arrive together
    if (key && key === this.lastUtteranceCompleteKey && now - this.lastUtteranceCompleteAt < 800) {
      return;
    }
    this.lastUtteranceCompleteKey = key || this.lastUtteranceCompleteKey;
    this.lastUtteranceCompleteAt = now;

    if (line) {
      const prev = this.committedTextSubject.value;
      const lastLine = prev.split('\n').pop()?.trim() ?? '';
      if (line !== lastLine) {
        this.committedTextSubject.next(prev ? `${prev}\n${line}` : line);
      }
      this.lastFinalCaptionSubject.next(line);
    }

    // Quran fields are often omitted — only store when present
    if (
      f.surah != null ||
      f.ayah != null ||
      f.surahName ||
      f.matchScore != null ||
      f.quranAligned != null
    ) {
      this.lastUtteranceMetaSubject.next({
        surah: f.surah,
        ayah: f.ayah,
        surahName: f.surahName,
        matchScore: f.matchScore,
        quranAligned: f.quranAligned,
      });
    }

    this.isSpeakingSubject.next(false);
    this.isEndingSpeechSubject.next(false);
    this.lastLockedWordSubject.next('');
    // Freeze last line into lockedText so pause / between-phrases still shows caption.
    // Next Partial replaces (liveTail set, locked cleared).
    this.liveTailSubject.next('');
    this.lockedTextSubject.next(line);
    this.publishLiveCaption();
    this.liveTranscriptSubject.next(this.committedTextSubject.value);
  }

  private clearLiveBuffers(): void {
    this.lockedTextSubject.next('');
    this.liveTailSubject.next('');
    this.publishLiveCaption();
  }

  private publishLiveCaption(): void {
    // Prefer live Partial.text; fall back to locked Final.stableText / StableTranscript
    const live = this.liveTailSubject.value.trim();
    const locked = this.lockedTextSubject.value.trim();
    this.liveTranscriptSubject.next(live || locked);
  }

  /**
   * Word Evaluation Engine — ONLY mushaf color / notes / cursor source.
   * Checklist:
   * - Never driven by Partial / Stable / Final / VadEvent
   * - Apply EVERY row in the array (not only last)
   * - status number or string name; overwrite earlier wordIndex (Missing→Correct)
   * - Unread = Hidden/pending (waiting). Missing = skipped AFTER scoring only
   * - Extra (4) = badge only — never wipe Correct/Wrong/Missing
   */
  applyWordEvaluations(evaluations: WordEvaluation[]): void {
    if (!Array.isArray(evaluations) || evaluations.length === 0) return;

    const words = this.evaluatedWordsSubject.value.map((w) => ({ ...w }));
    if (!words.length) return;

    // Paint by sequence; still apply every row
    const ordered = [...evaluations].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));

    let changed = false;

    for (const e of ordered) {
      const i = this.resolveEvalWordIndex(words, e.wordIndex);
      if (i < 0) {
        console.warn('[RecitationSession] WordEvaluationResult wordIndex out of range', e);
        continue;
      }

      const statusNum = this.statusToNumber(e.status);
      const incomingMessage = (e.message ?? '').trim();
      const incomingNotes = Array.isArray(e.notes) ? e.notes : [];

      // Extra (4) — badge only; never overwrite a scored mushaf color
      if (statusNum === 4) {
        const prev = words[i].status;
        if (prev === 'correct' || prev === 'wrong' || prev === 'missing') {
          words[i] = {
            ...words[i],
            hasExtra: true,
            userSpokenText: e.spokenWord || words[i].userSpokenText,
            uiMessage: incomingMessage || words[i].uiMessage,
            notes: incomingNotes.length ? incomingNotes : words[i].notes,
            sequence: e.sequence ?? words[i].sequence,
            source: 'backend',
          };
        } else {
          words[i] = {
            ...words[i],
            hasExtra: true,
            userSpokenText: e.spokenWord || words[i].userSpokenText,
            uiMessage: incomingMessage || words[i].uiMessage,
            notes: incomingNotes.length ? incomingNotes : words[i].notes,
            sequence: e.sequence ?? words[i].sequence,
            source: 'backend',
          };
        }
        changed = true;
        continue;
      }

      let nextStatus: WordStatus | null = null;
      if (statusNum === 1) {
        nextStatus = 'correct'; // notes / tashkeel = still green
      } else if (statusNum === 2) {
        nextStatus = 'wrong';
      } else if (statusNum === 3) {
        nextStatus = 'missing'; // skipped after scoring — not unread
      } else if (statusNum === 0) {
        // Hidden = unread/waiting — never paint unread as Missing; never wipe scored
        if (
          words[i].status === 'pending' ||
          words[i].status === 'current' ||
          words[i].status === 'provisional'
        ) {
          nextStatus = 'pending';
        } else {
          continue;
        }
      }

      if (!nextStatus) continue;

      // MERGE by wordIndex — later events overwrite (Missing → Correct, Wrong → Correct, …)
      words[i] = {
        ...words[i],
        status: nextStatus,
        source: 'backend',
        userSpokenText: e.spokenWord ?? words[i].userSpokenText,
        expectedWord: e.expectedWord || words[i].token.text,
        notes: incomingNotes,
        uiMessage: incomingMessage || words[i].uiMessage,
        sequence: e.sequence ?? words[i].sequence,
      };
      changed = true;

      if (!environment.production && (statusNum === 1 || statusNum === 2 || statusNum === 3)) {
        console.log('[EVAL→mushaf]', {
          wordIndex: e.wordIndex,
          resolvedIndex: i,
          text: words[i].token.text,
          status: nextStatus,
          message: incomingMessage,
        });
      }
    }

    if (!changed) return;

    // Cursor = highest Correct/Wrong/Missing index + 1
    let maxAdvancing = -1;
    for (const e of evaluations) {
      const st = this.statusToNumber(e.status);
      const i = this.resolveEvalWordIndex(words, e.wordIndex);
      if (i < 0) continue;
      if ((st === 1 || st === 2 || st === 3) && i > maxAdvancing) {
        maxAdvancing = i;
      }
    }
    let cursor = this.currentIndexSubject.value;
    if (maxAdvancing >= 0) {
      cursor = maxAdvancing + 1;
    }

    this.publishWordState(words, cursor);
  }

  /**
   * Map BE GlobalIndex (wordIndex) → FE evaluatedWords array index.
   * Prefers token.id === globalIndex when present (session words), else array index.
   */
  private resolveEvalWordIndex(words: EvaluatedWord[], wordIndex: number): number {
    if (!Number.isFinite(wordIndex) || wordIndex < 0) return -1;

    if (
      wordIndex < words.length &&
      Number(words[wordIndex].token.id) === wordIndex
    ) {
      return wordIndex;
    }

    const byId = words.findIndex((w) => Number(w.token.id) === wordIndex);
    if (byId >= 0) return byId;

    if (wordIndex < words.length) return wordIndex;
    return -1;
  }

  /**
   * Build mushaf + evaluated list from backend SessionWords (GlobalIndex = wordIndex).
   * Words are sorted by globalIndex so array index matches BE when contiguous 0..n-1.
   */
  private hydrateMushafFromSessionWords(sessionWords: SessionWord[]): void {
    const sorted = [...sessionWords].sort((a, b) => a.globalIndex - b.globalIndex);

    if (!environment.production) {
      for (let i = 0; i < sorted.length; i++) {
        if (sorted[i].globalIndex !== i) {
          console.warn(
            '[RecitationSession] SessionWord.globalIndex not contiguous',
            { expected: i, got: sorted[i].globalIndex },
          );
          break;
        }
      }
    }

    const allAyahs: QuranAyahData[] = [];
    const allTokens: QuranWordToken[] = [];
    let currentAyah: QuranAyahData | null = null;
    let currentAyahWords: string[] = [];

    for (const w of sorted) {
      const token: QuranWordToken = {
        id: String(w.globalIndex),
        surahId: w.surahNumber,
        ayahNumber: w.ayahNumber,
        wordIndex: w.wordNumber,
        text: w.text,
        cleanText: w.normalizedText,
        isAyahMarker: this.quranDataService.isAyahMarkerToken(w.text),
      };
      allTokens.push(token);

      if (
        !currentAyah ||
        currentAyah.surahId !== w.surahNumber ||
        currentAyah.ayahNumber !== w.ayahNumber
      ) {
        if (currentAyah) {
          currentAyah.text = currentAyahWords.join(' ');
          allAyahs.push(currentAyah);
        }
        currentAyah = {
          surahId: w.surahNumber,
          ayahNumber: w.ayahNumber,
          text: '',
          words: [],
        };
        currentAyahWords = [];
      }

      currentAyah.words.push(token);
      currentAyahWords.push(w.text);
    }

    if (currentAyah) {
      currentAyah.text = currentAyahWords.join(' ');
      allAyahs.push(currentAyah);
    }

    this.ayahsSubject.next(allAyahs);
    this.evaluatedWordsSubject.next(
      allTokens.map((token, index) => ({
        token,
        status: index === 0 ? ('current' as const) : ('pending' as const),
      })),
    );
    this.currentIndexSubject.next(0);
  }

  /** Flatten GET ayah words in order into GlobalIndex-aligned evaluated list. */
  private hydrateMushafFromAyahs(ayahs: QuranAyahData[]): void {
    this.ayahsSubject.next(ayahs);
    const allTokens: QuranWordToken[] = [];
    ayahs.forEach((a) => allTokens.push(...a.words));
    this.evaluatedWordsSubject.next(
      allTokens.map((token, index) => ({
        token,
        status: index === 0 ? ('current' as const) : ('pending' as const),
      })),
    );
    this.currentIndexSubject.next(0);
  }

  private publishWordState(words: EvaluatedWord[], cursor: number): void {
    for (let i = 0; i < words.length; i++) {
      if (words[i].status === 'current') {
        words[i] = { ...words[i], status: 'pending' };
      }
    }

    // Skip already-scored words (look-ahead Missing / markers) so cursor lands on next unread
    while (
      cursor < words.length &&
      words[cursor].status !== 'pending' &&
      words[cursor].status !== 'current'
    ) {
      cursor += 1;
    }

    if (cursor < words.length) {
      const at = words[cursor];
      if (at.status === 'pending') {
        words[cursor] = { ...at, status: 'current' };
      }
    } else {
      cursor = words.length;
    }

    this.currentIndexSubject.next(cursor);
    this.evaluatedWordsSubject.next(words);
  }

  /** ASP enum number, or legacy string name → number */
  private statusToNumber(raw: number | string): number {
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return raw;
    }
    const n = Number(raw);
    if (Number.isFinite(n) && String(raw).trim() !== '') {
      return n;
    }
    switch (String(raw ?? '').trim()) {
      case 'Hidden':
      case 'hidden':
        return 0;
      case 'Correct':
      case 'correct':
        return 1;
      case 'Wrong':
      case 'wrong':
        return 2;
      case 'Missing':
      case 'missing':
        return 3;
      case 'Extra':
      case 'extra':
        return 4;
      default:
        return -1;
    }
  }

  private unbindHubEvents(): void {
    if (this.hubEventsSub) {
      this.hubEventsSub.unsubscribe();
      this.hubEventsSub = null;
    }
  }

  /**
   * Forward mic Float32 chunks only after StartStreaming has succeeded.
   * Uses non-blocking hub.send — never await per chunk.
   */
  private startAudioChunkForwarding(): void {
    this.stopAudioChunkForwarding();
    this.chunksSentSubject.next(0);
    this.isStreamingSubject.next(true);

    this.audioChunkSub = this.recitationAudio.pcmChunk$.subscribe((chunk) => {
      if (this.isPausedSubject.value) return;
      if (!this.recitationHub.isStreaming) return;

      const sent = this.recitationHub.sendAudioChunk(chunk);
      if (sent) {
        this.chunksSentSubject.next(this.chunksSentSubject.value + 1);
      }
    });
  }

  private stopAudioChunkForwarding(): void {
    if (this.audioChunkSub) {
      this.audioChunkSub.unsubscribe();
      this.audioChunkSub = null;
    }
    this.isStreamingSubject.next(false);
  }

  private startTimer(): void {
    this.stopTimer();
    this.timerInterval = setInterval(() => {
      if (!this.isPausedSubject.value && this.isLiveSubject.value) {
        this.elapsedTimeSubject.next(this.elapsedTimeSubject.value + 1);
      }
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  private startSimulationEngine(): void {
    this.stopSimulation();

    this.simulationInterval = setInterval(() => {
      if (this.isPausedSubject.value || !this.isLiveSubject.value) return;

      const words = [...this.evaluatedWordsSubject.value];
      const curIdx = this.currentIndexSubject.value;

      if (curIdx >= words.length) {
        void this.endLiveSession();
        return;
      }

      const chance = Math.random();
      if (chance < 0.82) {
        words[curIdx].status = 'correct';
      } else if (chance < 0.92) {
        words[curIdx].status = 'wrong';
      } else {
        words[curIdx].status = 'missing';
      }

      const nextIdx = curIdx + 1;
      if (nextIdx < words.length) {
        words[nextIdx].status = 'current';
        this.currentIndexSubject.next(nextIdx);
      } else {
        this.currentIndexSubject.next(words.length);
      }

      this.evaluatedWordsSubject.next(words);

      const recognizedSoFar = words
        .slice(0, nextIdx)
        .map((w) => w.token.text)
        .join(' ');
      this.liveTranscriptSubject.next(recognizedSoFar || 'جاري التقاط التلاوة...');
    }, 2800);
  }

  private stopSimulation(): void {
    if (this.simulationInterval) {
      clearInterval(this.simulationInterval);
      this.simulationInterval = null;
    }
  }

  public calculateSummaryStats(): SessionSummaryStats {
    const config = this.activeConfigSubject.value;
    const words = this.evaluatedWordsSubject.value;

    let surahNameArabic = 'سورة';
    let isMultiSurah = false;
    let surahDisplayLabel = '';

    if (config?.surahRanges && config.surahRanges.length > 1) {
      isMultiSurah = true;
      const names = config.surahRanges.map((r) => {
        const s = this.quranDataService.getSurahById(r.surahNumber);
        return s ? s.nameArabic : `سورة ${r.surahNumber}`;
      });
      surahNameArabic = names.join(' و');
      surahDisplayLabel = config.surahRanges
        .map((r) => {
          const s = this.quranDataService.getSurahById(r.surahNumber);
          const name = s ? s.nameArabic : `سورة ${r.surahNumber}`;
          return `${name} (${r.startAyah}-${r.endAyah})`;
        })
        .join('، ');
    } else {
      const surah = config ? this.quranDataService.getSurahById(config.surahId) : null;
      surahNameArabic = surah ? surah.nameArabic : 'سورة';
      surahDisplayLabel = config ? `${surahNameArabic} (${config.startAyah}-${config.endAyah})` : surahNameArabic;
    }

    let correctCount = 0;
    let wrongCount = 0;
    let missingCount = 0;
    let extraCount = 0;

    words.forEach((w) => {
      if (w.token.isAyahMarker) return;
      if (w.status === 'correct') correctCount++;
      else if (w.status === 'wrong') wrongCount++;
      else if (w.status === 'missing') missingCount++;
      else if (w.status === 'extra') extraCount++;
    });

    const scored = words.filter((w) => !w.token.isAyahMarker);
    const totalWords = scored.length || 1;
    const accuracyScore = Math.round((correctCount / totalWords) * 100);

    return {
      surahNameArabic,
      surahId: config?.surahId || 1,
      startAyah: config?.startAyah || 1,
      endAyah: config?.endAyah || 1,
      totalWords,
      correctCount,
      wrongCount,
      missingCount,
      extraCount,
      accuracyScore,
      durationSeconds: this.elapsedTimeSubject.value,
      surahRanges: config?.surahRanges,
      isMultiSurah,
      surahDisplayLabel,
    };
  }
}
