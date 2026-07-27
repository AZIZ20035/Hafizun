import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, firstValueFrom } from 'rxjs';
import { QuranAyahData, QuranDataService, QuranWordToken } from './quran-data.service';
import { RecitationApiError, RecitationApiService } from './recitation-api.service';
import { RecitationHubService } from './recitation-hub.service';
import { TokenService } from './token.service';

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
  private readonly recitationHub = inject(RecitationHubService);
  private readonly tokenService = inject(TokenService);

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
  liveTranscript$: Observable<string> = this.liveTranscriptSubject.asObservable();

  private backendSessionIdSubject = new BehaviorSubject<string | null>(null);
  backendSessionId$: Observable<string | null> = this.backendSessionIdSubject.asObservable();

  private timerInterval: ReturnType<typeof setInterval> | null = null;
  private simulationInterval: ReturnType<typeof setInterval> | null = null;
  private teardownInFlight: Promise<void> | null = null;

  get backendSessionId(): string | null {
    return this.backendSessionIdSubject.value;
  }

  /**
   * Recommended order:
   * 1) Load ayahs locally
   * 2) POST /api/recitation/session/start → sessionId
   * 3) SignalR connect → JoinSession(sessionId)
   */
  async startLiveSession(config: SessionConfig): Promise<void> {
    this.stopSimulation();
    this.stopTimer();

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

    try {
      const { sessionId } = await this.recitationApi.startSession({
        surahNumber: config.surahId,
        startAyah: config.startAyah,
        endAyah: config.endAyah,
      });

      this.backendSessionIdSubject.next(sessionId);

      const token = this.tokenService.getAccessToken();
      await this.recitationHub.connect(token);
      await this.recitationHub.joinSession(sessionId);

      this.isLiveSubject.next(true);
      this.isPausedSubject.next(false);
      this.liveTranscriptSubject.next('الجلسة متصلة — جاهز للتسميع');
      this.startTimer();

      // Local demo coloring stays off while hub is live (no transcript events yet).
      // this.startSimulationEngine();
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
   * LeaveSession → DELETE end → hub.stop()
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
      const sessionId = this.backendSessionIdSubject.value ?? this.recitationHub.currentSessionId;

      try {
        if (sessionId) {
          await this.recitationHub.leaveSession(sessionId);
        }
      } catch (err) {
        console.warn('[RecitationSession] LeaveSession failed', err);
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
    this.backendSessionIdSubject.next(null);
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
