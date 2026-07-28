import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import {
  EvaluatedWord,
  RecitationSessionService,
  SessionConfig,
  SessionSummaryStats,
  WordStatus,
} from '../../core/services/recitation-session.service';
import { RecitationAudioService } from '../../core/services/recitation-audio.service';
import { QuranAyahData, QuranDataService, Surah } from '../../core/services/quran-data.service';
import { ThemeService } from '../../core/services/theme.service';
import { ToastService } from '../../core/services/toast.service';
import { RecitationApiError } from '../../core/services/recitation-api.service';

@Component({
  selector: 'app-tarteel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './tarteel.component.html',
  styleUrl: './tarteel.component.css',
})
export class TarteelComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('portalRoot', { static: true }) portalRoot!: ElementRef<HTMLElement>;

  activeConfig: SessionConfig | null = null;
  activeSurah: Surah | undefined = undefined;
  ayahs: QuranAyahData[] = [];
  evaluatedWords: EvaluatedWord[] = [];
  currentWordIndex = 0;

  isLive = false;
  isPaused = false;
  isCompleted = false;

  elapsedSeconds = 0;
  volumeLevel = 0;

  showPauseModal = false;
  showMenuDropdown = false;
  showMistakesSheet = false;
  showCloseConfirmModal = false;
  isFullscreen = false;
  ayahEnter = true;
  summaryStats: SessionSummaryStats | null = null;

  /** Audio streaming state */
  isStreaming = false;
  chunksSent = 0;
  /** True while StopStreaming + DELETE end + hub.stop are running */
  isEndingSession = false;
  endingMessage = '';

  /** Realtime ASR transcript (hub-only, no word matching yet) */
  committedText = '';
  liveText = '';

  /** Wave bar multipliers for mic visualizer */
  readonly voiceBars = [0.45, 0.75, 1.15, 0.65, 1.4, 0.9, 1.25, 0.8, 1.35, 0.55, 1.05];

  private lastAyahNumber: number | null = null;
  private subs = new Subscription();

  constructor(
    public sessionService: RecitationSessionService,
    public audioService: RecitationAudioService,
    public themeService: ThemeService,
    private quranDataService: QuranDataService,
    private router: Router,
    private toast: ToastService,
  ) { }

  ngOnInit(): void {
    this.subs.add(
      this.sessionService.activeConfig$.subscribe((config) => {
        if (!config) {
          this.router.navigate(['/app/session-setup']);
          return;
        }
        this.activeConfig = config;
        this.activeSurah = this.quranDataService.getSurahById(config.surahId);
      }),
    );

    this.subs.add(this.sessionService.ayahs$.subscribe((a) => (this.ayahs = a)));

    this.subs.add(
      this.sessionService.evaluatedWords$.subscribe((words) => {
        this.evaluatedWords = words;
      }),
    );

    this.subs.add(
      this.sessionService.currentIndex$.subscribe((idx) => {
        this.currentWordIndex = idx;
        this.triggerAyahEnterIfNeeded();
      }),
    );
    this.subs.add(this.sessionService.isLive$.subscribe((v) => (this.isLive = v)));
    this.subs.add(this.sessionService.isPaused$.subscribe((v) => (this.isPaused = v)));
    this.subs.add(this.sessionService.isCompleted$.subscribe((v) => (this.isCompleted = v)));
    this.subs.add(this.sessionService.elapsedTime$.subscribe((t) => (this.elapsedSeconds = t)));
    this.subs.add(this.audioService.volumeLevel$.subscribe((v) => (this.volumeLevel = v)));

    // Audio streaming indicators
    this.subs.add(this.sessionService.isStreaming$.subscribe((v) => (this.isStreaming = v)));
    this.subs.add(this.sessionService.chunksSent$.subscribe((v) => (this.chunksSent = v)));

    // Realtime ASR transcript
    this.subs.add(this.sessionService.committedText$.subscribe((t) => (this.committedText = t)));
    this.subs.add(this.sessionService.liveText$.subscribe((t) => (this.liveText = t)));

    this.audioService.startRecording();
  }

  ngAfterViewInit(): void {
    void this.enterFullscreen();
  }

  ngOnDestroy(): void {
    this.audioService.stopRecording();
    this.subs.unsubscribe();
    void this.exitFullscreen(false);
    // Safety net if user leaves without confirmClose
    if (this.sessionService.backendSessionId) {
      void this.sessionService.abandonSession();
    }
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    this.isFullscreen = !!document.fullscreenElement;
  }

  // ─── Fullscreen ──────────────────────────────────────────────────────────
  async enterFullscreen(): Promise<void> {
    if (document.fullscreenElement) {
      this.isFullscreen = true;
      return;
    }
    const el = this.portalRoot?.nativeElement ?? document.documentElement;
    try {
      await el.requestFullscreen();
      this.isFullscreen = true;
    } catch {
      // Gesture may be required; CSS portal still covers the viewport
      this.isFullscreen = false;
    }
  }

  async exitFullscreen(navigateAway = true): Promise<void> {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      /* ignore */
    }
    this.isFullscreen = false;
    if (navigateAway) {
      this.audioService.stopRecording();
      this.router.navigate(['/app/session-setup']);
    }
  }

  async toggleFullscreen(): Promise<void> {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await this.enterFullscreen();
    }
  }

  // ─── Session Controls ────────────────────────────────────────────────────
  pause(): void {
    this.sessionService.pauseSession();
    this.audioService.stopRecording();
    this.showPauseModal = true;
    this.showMenuDropdown = false;
  }

  resume(): void {
    this.sessionService.resumeSession();
    this.audioService.startRecording();
    this.showPauseModal = false;
    this.showMenuDropdown = false;
  }

  toggleMic(): void {
    if (this.isPaused) {
      this.resume();
    } else {
      this.pause();
    }
  }

  async endSession(): Promise<void> {
    if (this.isEndingSession) return;

    this.isEndingSession = true;
    this.endingMessage = 'جاري إنهاء الجلسة وإغلاق الاتصال...';
    this.showMenuDropdown = false;
    this.audioService.stopRecording();

    try {
      this.summaryStats = await this.sessionService.endLiveSession();
      this.showPauseModal = false;
      this.showMistakesSheet = false;
      this.showCloseConfirmModal = false;
      this.toast.success('تم إنهاء الجلسة بنجاح', { durationMs: 2500 });
    } catch (err) {
      const apiErr = RecitationApiError.fromHttp(err, 'تعذر إنهاء الجلسة بالكامل. تم إغلاق الواجهة محلياً.');
      this.toast.error(apiErr.message, { durationMs: 4500 });
      // Still mark local session complete so the user is not stuck
      this.summaryStats = this.sessionService.calculateSummaryStats();
      this.showPauseModal = false;
      this.showCloseConfirmModal = false;
    } finally {
      this.isEndingSession = false;
      this.endingMessage = '';
    }
  }

  async restartSession(): Promise<void> {
    if (!this.activeConfig || this.isEndingSession) return;
    try {
      await this.sessionService.startLiveSession(this.activeConfig);
      this.audioService.startRecording();
      this.summaryStats = null;
      this.showPauseModal = false;
      this.showCloseConfirmModal = false;
      this.lastAyahNumber = null;
      this.toast.success('تم إعادة بدء الجلسة', { durationMs: 2000 });
    } catch (err) {
      const apiErr = RecitationApiError.fromHttp(err, 'تعذر إعادة بدء الجلسة.');
      this.toast.error(apiErr.message, { durationMs: 4500 });
    }
  }

  /** Top-bar X — ask before leaving */
  requestClose(): void {
    if (this.isEndingSession) return;
    this.showMenuDropdown = false;
    this.showCloseConfirmModal = true;
  }

  cancelClose(): void {
    if (this.isEndingSession) return;
    this.showCloseConfirmModal = false;
  }

  async confirmClose(): Promise<void> {
    if (this.isEndingSession) return;

    this.isEndingSession = true;
    this.endingMessage = 'جاري إنهاء الجلسة والخروج...';
    this.audioService.stopRecording();

    try {
      await this.sessionService.abandonSession();
      this.toast.success('تم إنهاء الجلسة', { durationMs: 2000 });
      this.showCloseConfirmModal = false;
      void this.exitFullscreen(true);
    } catch (err) {
      const apiErr = RecitationApiError.fromHttp(err, 'تعذر إغلاق الاتصال بالكامل.');
      this.toast.error(apiErr.message, { durationMs: 4000 });
      this.showCloseConfirmModal = false;
      void this.exitFullscreen(true);
    } finally {
      this.isEndingSession = false;
      this.endingMessage = '';
    }
  }

  goToSetup(): void {
    this.requestClose();
  }

  voiceBarHeight(factor: number): number {
    if (this.isPaused) return 12;
    return Math.max(12, Math.min(100, this.volumeLevel * factor * 0.9 + 12));
  }

  // ─── UI Helpers ──────────────────────────────────────────────────────────
  toggleTheme(): void {
    this.themeService.toggleTheme();
  }

  toggleMenu(): void {
    this.showMenuDropdown = !this.showMenuDropdown;
  }

  toggleMistakesSheet(): void {
    this.showMistakesSheet = !this.showMistakesSheet;
  }

  closeMistakesSheet(): void {
    this.showMistakesSheet = false;
  }

  advanceWord(status: WordStatus = 'correct'): void {
    if (!this.evaluatedWords.length) return;
    const idx = this.currentWordIndex;
    if (idx >= this.evaluatedWords.length) return;

    const words = [...this.evaluatedWords];
    words[idx] = { ...words[idx], status };

    const nextIdx = idx + 1;
    if (nextIdx < words.length) {
      words[nextIdx] = { ...words[nextIdx], status: 'current' };
      (this.sessionService as any).currentIndexSubject.next(nextIdx);
    } else {
      (this.sessionService as any).currentIndexSubject.next(words.length);
    }
    (this.sessionService as any).evaluatedWordsSubject.next(words);
  }

  private triggerAyahEnterIfNeeded(): void {
    const n = this.currentAyahNumber;
    if (this.lastAyahNumber !== null && this.lastAyahNumber !== n) {
      this.ayahEnter = false;
      requestAnimationFrame(() => {
        this.ayahEnter = true;
      });
    }
    this.lastAyahNumber = n;
  }

  // ─── Computed ────────────────────────────────────────────────────────────
  get currentAyah(): QuranAyahData | undefined {
    return this.ayahs.find((a) => a.ayahNumber === this.currentAyahNumber);
  }

  get nextAyah(): QuranAyahData | undefined {
    const cur = this.currentAyahNumber;
    return this.ayahs.find((a) => a.ayahNumber === cur + 1);
  }

  get currentAyahNumber(): number {
    const word = this.evaluatedWords[this.currentWordIndex];
    return word?.token?.ayahNumber ?? this.activeConfig?.startAyah ?? 1;
  }

  get progressPercent(): number {
    if (!this.evaluatedWords.length) return 0;
    return Math.min(100, Math.round((this.currentWordIndex / this.evaluatedWords.length) * 100));
  }

  get recitedCount(): number {
    return this.evaluatedWords.filter((w) => w.status === 'correct').length;
  }

  get errorsCount(): number {
    return this.evaluatedWords.filter(
      (w) => w.status === 'wrong' || w.status === 'missing' || w.status === 'extra',
    ).length;
  }

  get errorWords(): EvaluatedWord[] {
    return this.evaluatedWords.filter((w) => w.status === 'wrong' || w.status === 'missing');
  }

  getWordStatus(surahId: number, ayahNum: number, wordIndex: number): WordStatus {
    const w = this.evaluatedWords.find(
      (x) =>
        x.token.surahId === surahId &&
        x.token.ayahNumber === ayahNum &&
        x.token.wordIndex === wordIndex,
    );
    return w?.status ?? 'pending';
  }

  formatTimer(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  toAr(num: number | string | undefined | null): string {
    if (num === null || num === undefined) return '';
    const d = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return num.toString().replace(/\d/g, (c) => d[+c]);
  }

  /** qpc-hafs: Arabic-Indic digits alone render as the circled ayah ornament (no U+06DD). */
  ayahEndMarker(n: number): string {
    return this.toAr(n);
  }
}

