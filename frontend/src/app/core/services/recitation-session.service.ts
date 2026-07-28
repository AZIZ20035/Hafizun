import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, Subscription, firstValueFrom } from 'rxjs';
import { QuranAyahData, QuranDataService, QuranWordToken } from './quran-data.service';
import { RecitationApiError, RecitationApiService } from './recitation-api.service';
import { RecitationAudioService } from './recitation-audio.service';
import { RecitationHubService } from './recitation-hub.service';
import { TokenService } from './token.service';
import { ToastService } from './toast.service';

export type SessionMode = 'free' | 'test' | 'revision';

export type WordStatus = 'pending' | 'current' | 'correct' | 'wrong' | 'missing' | 'extra';

export interface EvaluatedWord {
  token: QuranWordToken;
  status: WordStatus;
  userSpokenText?: string;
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
  /** @deprecated Prefer liveText$ / committedText$ for ASR display */
  liveTranscript$: Observable<string> = this.liveTranscriptSubject.asObservable();

  /** Current PartialTranscript only (replace, never append). */
  private liveTextSubject = new BehaviorSubject<string>('');
  liveText$: Observable<string> = this.liveTextSubject.asObservable();

  /** FinalTranscript lines appended here. */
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
    this.liveTextSubject.next('');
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
    this.liveTextSubject.next('');
    this.committedTextSubject.next('');
    this.backendSessionIdSubject.next(null);
    this.isStreamingSubject.next(false);
    this.chunksSentSubject.next(0);
  }

  // ─── Audio Chunk Forwarding ──────────────────────────────────────────

  private bindHubEvents(): void {
    this.unbindHubEvents();
    this.hubEventsSub = new Subscription();

    // Partial = replace live line only (full current draft)
    this.hubEventsSub.add(
      this.recitationHub.partialTranscript$.subscribe((text) => {
        const line = text ?? '';
        this.liveTextSubject.next(line);
        this.liveTranscriptSubject.next(line);
      }),
    );

    // Final = append once, then clear live line
    this.hubEventsSub.add(
      this.recitationHub.finalTranscript$.subscribe((text) => {
        const line = (text ?? '').trim();
        if (line) {
          const prev = this.committedTextSubject.value;
          this.committedTextSubject.next(prev ? `${prev}\n${line}` : line);
        }
        this.liveTextSubject.next('');
        this.liveTranscriptSubject.next(this.committedTextSubject.value);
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
        this.liveTextSubject.next('');
      }),
    );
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
