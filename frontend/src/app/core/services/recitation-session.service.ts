import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, Subscription, firstValueFrom } from 'rxjs';
import { QuranAyahData, QuranDataService, QuranWordToken } from './quran-data.service';
import { RecitationApiError, RecitationApiService } from './recitation-api.service';
import { RecitationAudioService } from './recitation-audio.service';
import {
  RecitationHubService,
  WordEvaluation,
  WordEvaluationNote,
  FinalTranscriptPayload,
  computeLiveTail,
} from './recitation-hub.service';
import { TokenService } from './token.service';
import { ToastService } from './toast.service';

export type SessionMode = 'free' | 'test' | 'revision';

export type WordStatus = 'pending' | 'current' | 'correct' | 'wrong' | 'missing' | 'extra' | 'provisional';

export interface EvaluatedWord {
  token: QuranWordToken;
  status: WordStatus;
  userSpokenText?: string;
  expectedWord?: string;
  notes?: WordEvaluationNote[];
  /** backend = WordEvaluationResult only (never from Partial/Final) */
  source?: 'backend';
}

export interface SessionConfig {
  surahId: number;
  startAyah: number;
  endAyah: number;
  mode: SessionMode;
  showText: boolean;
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

  private backendSessionIdSubject = new BehaviorSubject<string | null>(null);
  backendSessionId$: Observable<string | null> = this.backendSessionIdSubject.asObservable();

  private timerInterval: ReturnType<typeof setInterval> | null = null;
  private simulationInterval: ReturnType<typeof setInterval> | null = null;
  private teardownInFlight: Promise<void> | null = null;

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
   *    16 kHz mono, ~20–40 ms chunks (no long buffering / no await per chunk)
   * 5) StopStreaming → DELETE end → connection.stop()
   */
  async startLiveSession(config: SessionConfig): Promise<void> {
    this.stopSimulation();
    this.stopTimer();
    this.unbindHubEvents();

    // Tear down any previous backend session first
    await this.teardownBackendSession();

    this.activeConfigSubject.next(config);

    const ayahsData = await firstValueFrom(
      this.quranDataService.getSurahAyahsFromApi(config.surahId, config.startAyah, config.endAyah),
    );

    this.ayahsSubject.next(ayahsData);

    const allTokens: QuranWordToken[] = [];
    ayahsData.forEach((a) => allTokens.push(...a.words));

    const initialEvaluated: EvaluatedWord[] = allTokens.map((token, index) => ({
      token,
      status: index === 0 ? 'current' : 'pending',
    }));

    this.evaluatedWordsSubject.next(initialEvaluated);
    this.currentIndexSubject.next(0);
    this.isCompletedSubject.next(false);
    this.elapsedTimeSubject.next(0);
    this.liveTranscriptSubject.next('جاري بدء الجلسة والاتصال بالخادم...');
    this.lockedTextSubject.next('');
    this.liveTailSubject.next('');
    this.lastFinalCaptionSubject.next('');
    this.committedTextSubject.next('');

    try {
      const { sessionId } = await this.recitationApi.startSession({
        surahNumber: config.surahId,
        startAyah: config.startAyah,
        endAyah: config.endAyah,
      });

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
      await this.teardownBackendSession();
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
    this.liveTranscriptSubject.next('التسميع متوقف مؤقتاً.');
  }

  resumeSession(): void {
    if (!this.isLiveSubject.value) return;
    this.isPausedSubject.next(false);
    this.startTimer();
    this.liveTranscriptSubject.next('جاري التسميع...');
  }

  /**
   * End local UI session and close backend resources:
   * StopStreaming → DELETE end → hub.stop()
   */
  async endLiveSession(): Promise<SessionSummaryStats> {
    this.stopTimer();
    this.stopSimulation();

    this.isLiveSubject.next(false);
    this.isPausedSubject.next(false);
    this.isCompletedSubject.next(true);

    const stats = this.calculateSummaryStats();
    await this.teardownBackendSession();
    return stats;
  }

  endSession(): SessionSummaryStats {
    this.stopTimer();
    this.stopSimulation();
    this.isLiveSubject.next(false);
    this.isPausedSubject.next(false);
    this.isCompletedSubject.next(true);
    const stats = this.calculateSummaryStats();
    void this.teardownBackendSession();
    return stats;
  }

  async abandonSession(): Promise<void> {
    this.stopTimer();
    this.stopSimulation();
    this.isLiveSubject.next(false);
    this.isPausedSubject.next(false);
    await this.teardownBackendSession();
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

  private async teardownBackendSession(): Promise<void> {
    if (this.teardownInFlight) {
      return this.teardownInFlight;
    }

    this.teardownInFlight = (async () => {
      this.stopAudioChunkForwarding();
      this.unbindHubEvents();

      const sessionId = this.backendSessionIdSubject.value;

      try {
        await this.recitationHub.stopStreaming();
      } catch (err) {
        console.warn('[RecitationSession] StopStreaming failed', err);
      }

      try {
        if (sessionId) {
          await this.recitationApi.endSession(sessionId);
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
    })();

    try {
      await this.teardownInFlight;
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
    this.backendSessionIdSubject.next(null);
    this.isStreamingSubject.next(false);
    this.chunksSentSubject.next(0);
  }

  // ─── Audio Chunk Forwarding ──────────────────────────────────────────

  private bindHubEvents(): void {
    this.unbindHubEvents();
    this.hubEventsSub = new Subscription();

    // Partial: locked ← stable; liveTail ← hypothesis − locked (never colors)
    this.hubEventsSub.add(
      this.recitationHub.partialTranscript$.subscribe((p) => {
        this.applyLockedText(p.stable || this.lockedTextSubject.value);
        const hyp = p.hypothesis || p.text || '';
        const tail =
          p.words?.length
            ? p.words
                .filter((w) => String(w.state).toLowerCase() === 'partial')
                .map((w) => w.text)
                .join(' ')
                .trim()
            : computeLiveTail(hyp, this.lockedTextSubject.value);
        this.liveTailSubject.next(tail);
        this.publishLiveCaption();
      }),
    );

    // Stable: grow locked text (monotonic within utterance)
    this.hubEventsSub.add(
      this.recitationHub.stableTranscript$.subscribe((s) => {
        this.applyLockedText(s.text);
        const combined = `${this.lockedTextSubject.value} ${this.liveTailSubject.value}`.trim();
        this.liveTailSubject.next(computeLiveTail(combined, this.lockedTextSubject.value));
        this.publishLiveCaption();
      }),
    );

    // Final: mid-ayah word lock OR finished flag — never color from this
    this.hubEventsSub.add(
      this.recitationHub.finalTranscript$.subscribe((f) => {
        this.handleFinalTranscript(f);
      }),
    );

    // Finished ayah/segment — save caption line + reset live buffers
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
        this.clearLiveBuffers();
      }),
    );

    // ONLY source of truth for mushaf word colors / notes / cursor
    this.hubEventsSub.add(
      this.recitationHub.wordEvaluationResult$.subscribe((evals) => {
        this.applyWordEvaluations(evals);
      }),
    );

    this.hubEventsSub.add(
      this.recitationHub.provisionalEvaluationResult$.subscribe((evals) => {
        this.applyProvisionalEvaluations(evals);
      }),
    );
  }

  private applyProvisionalEvaluations(evaluations: WordEvaluation[]): void {
    if (!Array.isArray(evaluations) || evaluations.length === 0) return;

    const words = this.evaluatedWordsSubject.value.map((w) => ({ ...w }));
    if (!words.length) return;

    let changed = false;

    for (const e of evaluations) {
      const i = e.wordIndex;
      if (i < 0 || i >= words.length) continue;

      const currentStatus = words[i].status;
      // Only apply provisional style if the word isn't already permanently locked
      if (currentStatus === 'pending' || currentStatus === 'current' || currentStatus === 'provisional') {
        const statusNum = this.statusToNumber(e.status);
        // 1 = Correct, 2 = Wrong. Both get provisional styling so the user feels immediate tracking
        // even if the partial hypothesis has merged words or slight errors.
        if (statusNum === 1 || statusNum === 2) {
          words[i] = {
            ...words[i],
            status: 'provisional',
            userSpokenText: e.spokenWord ?? words[i].userSpokenText,
          };
          changed = true;
        }
      }
    }

    if (changed) {
      this.evaluatedWordsSubject.next(words);
    }
  }

  /**
   * Locked text is monotonic (only grows) during one utterance.
   */
  private applyLockedText(next: string): void {
    const candidate = (next ?? '').trim();
    if (!candidate) return;
    const current = this.lockedTextSubject.value.trim();
    if (!current) {
      this.lockedTextSubject.next(candidate);
      return;
    }
    // Prefer extension of current lock; never shrink mid-utterance
    if (candidate.startsWith(current)) {
      this.lockedTextSubject.next(candidate);
      return;
    }
    if (current.startsWith(candidate)) {
      return;
    }
    // Divergence: keep the longer string (BE may re-send full stable)
    if (candidate.length >= current.length) {
      this.lockedTextSubject.next(candidate);
    }
  }

  private handleFinalTranscript(f: FinalTranscriptPayload): void {
    const locked = (f.stableText || f.text || '').trim();
    if (locked) {
      this.applyLockedText(locked);
      this.lastFinalCaptionSubject.next(this.lockedTextSubject.value);
    }

    if (f.isWordFinal) {
      // Mid-ayah word lock — wait for WordEvaluationResult for colors
      // Do NOT treat as finished verse; keep live buffers for next partials
      this.liveTailSubject.next('');
      this.publishLiveCaption();
      return;
    }

    if (f.utteranceComplete) {
      // Finished ayah handled by utteranceComplete$ (also emitted from hub when flag set)
      return;
    }

    this.publishLiveCaption();
  }

  private handleUtteranceComplete(f: FinalTranscriptPayload): void {
    const line = (f.stableText || f.text || this.lockedTextSubject.value || '').trim();
    if (line) {
      const prev = this.committedTextSubject.value;
      // Avoid double-append if Final+UtteranceComplete both fire with same text
      const lastLine = prev.split('\n').pop()?.trim() ?? '';
      if (line !== lastLine) {
        this.committedTextSubject.next(prev ? `${prev}\n${line}` : line);
      }
      this.lastFinalCaptionSubject.next(line);
    }
    this.clearLiveBuffers();
    this.liveTranscriptSubject.next(this.committedTextSubject.value);
  }

  private clearLiveBuffers(): void {
    this.lockedTextSubject.next('');
    this.liveTailSubject.next('');
    this.publishLiveCaption();
  }

  private publishLiveCaption(): void {
    const locked = this.lockedTextSubject.value.trim();
    const tail = this.liveTailSubject.value.trim();
    this.liveTranscriptSubject.next([locked, tail].filter(Boolean).join(' '));
  }

  /**
   * Word Evaluation Engine contract:
   * - Apply ALL items by wordIndex (session GlobalIndex)
   * - 1 Correct → green (notes stay warnings)
   * - 2 Wrong → red; cursor still advances
   * - 3 Missing → gray (skipped); cursor advances
   * - 4 Extra → ignore for now
   * - Cursor = last (Correct|Wrong|Missing).wordIndex + 1
   * - Never driven by Partial/Stable/Final transcripts
   */
  applyWordEvaluations(evaluations: WordEvaluation[]): void {
    if (!Array.isArray(evaluations) || evaluations.length === 0) return;

    const words = this.evaluatedWordsSubject.value.map((w) => ({ ...w }));
    if (!words.length) return;

    let changed = false;

    for (const e of evaluations) {
      const i = e.wordIndex;
      if (i < 0 || i >= words.length) {
        console.warn('[RecitationSession] WordEvaluationResult wordIndex out of range', e);
        continue;
      }

      const statusNum = this.statusToNumber(e.status);

      // Extra (4) — ignore for now
      if (statusNum === 4) continue;

      let nextStatus: WordStatus | null = null;
      if (statusNum === 1) {
        nextStatus = 'correct';
      } else if (statusNum === 2) {
        nextStatus = 'wrong';
      } else if (statusNum === 0) {
        nextStatus = 'pending'; // Hidden = unread/gray
      } else if (statusNum === 3) {
        nextStatus = 'missing'; // skipped — gray, not red
      }

      if (!nextStatus) continue;

      // Notes are warnings only — never turn Correct into Wrong
      words[i] = {
        ...words[i],
        status: nextStatus,
        source: 'backend',
        userSpokenText: e.spokenWord ?? words[i].userSpokenText,
        expectedWord: e.expectedWord || words[i].token.text,
        notes: Array.isArray(e.notes) ? e.notes : [],
      };
      changed = true;
    }

    if (!changed) return;

    // Cursor: advance past last Correct / Wrong / Missing in the batch
    const last = evaluations[evaluations.length - 1];
    const lastStatus = this.statusToNumber(last.status);
    let cursor = this.currentIndexSubject.value;

    if (lastStatus === 1 || lastStatus === 2 || lastStatus === 3) {
      cursor = last.wordIndex + 1;
    }

    this.publishWordState(words, cursor);
  }

  private publishWordState(words: EvaluatedWord[], cursor: number): void {
    for (let i = 0; i < words.length; i++) {
      if (words[i].status === 'current') {
        words[i] = { ...words[i], status: 'pending' };
      }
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
    const surah = config ? this.quranDataService.getSurahById(config.surahId) : null;
    const words = this.evaluatedWordsSubject.value;

    let correctCount = 0;
    let wrongCount = 0;
    let missingCount = 0;
    let extraCount = 0;

    words.forEach((w) => {
      if (w.status === 'correct') correctCount++;
      else if (w.status === 'wrong') wrongCount++;
      else if (w.status === 'missing') missingCount++;
      else if (w.status === 'extra') extraCount++;
    });

    const totalWords = words.length || 1;
    const accuracyScore = Math.round((correctCount / totalWords) * 100);

    return {
      surahNameArabic: surah ? surah.nameArabic : 'سورة',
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
    };
  }
}
