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
import {
  RecitationHubService,
  SignalRDevLogEntry,
} from '../../core/services/recitation-hub.service';
import { environment } from '../../../environments/environment';

export interface TranscriptAyahBlock {
  ayah: QuranAyahData;
  /** Mushaf words only (no ayah-number marker) */
  words: EvaluatedWord[];
  isActive: boolean;
  /** Fully evaluated ayah — stacked as a formed line at the top */
  isDone: boolean;
  hasWrong: boolean;
  correctCount: number;
  wrongCount: number;
  /** Show end-of-ayah ornament once the ayah is complete or marker evaluated */
  showVerseEnd: boolean;
}

@Component({
  selector: 'app-tarteel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './tarteel.component.html',
  styleUrl: './tarteel.component.css',
})
export class TarteelComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('portalRoot', { static: true }) portalRoot!: ElementRef<HTMLElement>;
  @ViewChild('transcriptScroll') transcriptScroll?: ElementRef<HTMLElement>;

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

  /** Last locked caption snapshot (optional / DEV) */
  finalCaption = '';
  /** Monotonic locked ASR text within current utterance */
  lockedText = '';
  /** Live partial hypothesis tail (never colors mushaf) */
  liveTail = '';
  /** @deprecated Prefer liveTail */
  livePartial = '';
  /** Backend VAD: user currently speaking */
  isSpeaking = false;
  /** Backend VAD: speech_end — optional “ending” indicator */
  isEndingSpeech = false;

  /** DEV-only plain SignalR log */
  readonly showDevAsrMonitor = !environment.production;
  signalrDevLogs: SignalRDevLogEntry[] = [];
  devLogText = '';
  private copyToastShown = false;

  /** Open note detail for a word that has evaluation notes (mushaf inline panel) */
  selectedNoteWord: EvaluatedWord | null = null;

  /** Notes sheet: selected error/warning opened in detail modal */
  selectedLoggerNote: EvaluatedWord | null = null;
  selectedLoggerNoteIndex = 0;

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
    private recitationHub: RecitationHubService,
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
        this.queueTranscriptScroll();
      }),
    );

    this.subs.add(
      this.sessionService.currentIndex$.subscribe((idx) => {
        this.currentWordIndex = idx;
        this.triggerAyahEnterIfNeeded();
        this.queueTranscriptScroll();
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

    // Locked caption (stable / word-final) — does not color words
    this.subs.add(
      this.sessionService.lockedText$.subscribe((t) => {
        this.lockedText = t;
        this.finalCaption = t;
        this.queueTranscriptScroll();
      }),
    );

    this.subs.add(
      this.sessionService.lastFinalCaption$.subscribe((t) => {
        if (t) this.finalCaption = t;
      }),
    );

    // Live tail = partial hypothesis only (cleared on utterance end / session end)
    this.subs.add(
      this.sessionService.liveTail$.subscribe((t) => {
        this.liveTail = t;
        this.livePartial = t;
      }),
    );

    this.subs.add(
      this.sessionService.isSpeaking$.subscribe((v) => {
        this.isSpeaking = v;
      }),
    );

    this.subs.add(
      this.sessionService.isEndingSpeech$.subscribe((v) => {
        this.isEndingSpeech = v;
      }),
    );

    if (this.showDevAsrMonitor) {
      this.subs.add(
        this.recitationHub.signalrDevLog$.subscribe((logs) => {
          this.signalrDevLogs = logs;
          this.devLogText =
            this.recitationHub.getDevLogText() ||
            '(waiting for Final / EVAL / UtteranceComplete / VAD…)';
        }),
      );
    }

    this.audioService.startRecording();
  }

  ngAfterViewInit(): void {
    void this.enterFullscreen();
  }

  ngOnDestroy(): void {
    if (this.scrollRaf != null) {
      cancelAnimationFrame(this.scrollRaf);
      this.scrollRaf = null;
    }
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
    // Keep mic open; session pause stops hub streaming (avoids silent ASR end)
    this.sessionService.pauseSession();
    this.showPauseModal = true;
    this.showMenuDropdown = false;
  }

  async resume(): Promise<void> {
    this.showPauseModal = false;
    this.showMenuDropdown = false;
    const micOk = await this.audioService.startRecording();
    if (!micOk) {
      this.toast.error('تعذر تشغيل الميكروفون. تحقق من الصلاحيات.', { durationMs: 4000 });
    }
    this.sessionService.resumeSession();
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

  /**
   * Completed ayahs form full mushaf lines and stack above.
   * Active ayah shows only WordEvaluationResult-revealed words (not Final dump).
   */
  get transcriptBlocks(): TranscriptAyahBlock[] {
    const current = this.currentAyahNumber;
    const blocks: TranscriptAyahBlock[] = [];

    for (const ayah of this.ayahs) {
      const ayahWords = this.evaluatedWords.filter(
        (w) => w.token.surahId === ayah.surahId && w.token.ayahNumber === ayah.ayahNumber,
      );
      const mushafWords = ayahWords.filter((w) => !w.token.isAyahMarker);
      const marker = ayahWords.find((w) => w.token.isAyahMarker);

      const revealedMushaf = mushafWords.filter(
        (w) =>
          w.status === 'correct' ||
          w.status === 'wrong' ||
          w.status === 'missing' ||
          w.status === 'current',
      );
      const isEvaluated = (w: EvaluatedWord) =>
        w.status === 'correct' || w.status === 'wrong' || w.status === 'missing';

      const allMushafDone =
        mushafWords.length > 0 && mushafWords.every((w) => isEvaluated(w));
      const markerDone = !marker || isEvaluated(marker);
      const ayahComplete = allMushafDone && markerDone;

      const isActive = ayah.ayahNumber === current;
      if (!isActive && revealedMushaf.length === 0) continue;

      const correctCount = revealedMushaf.filter((w) => w.status === 'correct').length;
      const wrongCount = revealedMushaf.filter((w) => w.status === 'wrong').length;

      // Done ayahs: show the full formed ayah (all mushaf words), not a raw caption
      const wordsForDisplay = ayahComplete ? mushafWords : revealedMushaf;

      blocks.push({
        ayah,
        words: wordsForDisplay,
        isActive: isActive && !ayahComplete,
        isDone: ayahComplete,
        hasWrong: wrongCount > 0,
        correctCount,
        wrongCount,
        showVerseEnd: ayahComplete || (!!marker && isEvaluated(marker)),
      });
    }

    // Stable order: completed ayahs first (by ayah number), then active
    return blocks.sort((a, b) => {
      if (a.isDone !== b.isDone) return a.isDone ? -1 : 1;
      return a.ayah.ayahNumber - b.ayah.ayahNumber;
    });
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
    return this.evaluatedWords.filter(
      (w) => w.status === 'correct' && !w.token.isAyahMarker,
    ).length;
  }

  get errorsCount(): number {
    return this.evaluatedWords.filter(
      (w) =>
        !w.token.isAyahMarker &&
        (w.status === 'wrong' || w.status === 'missing' || w.status === 'extra'),
    ).length;
  }

  get errorWords(): EvaluatedWord[] {
    return this.evaluatedWords.filter(
      (w) => !w.token.isAyahMarker && (w.status === 'wrong' || w.status === 'missing'),
    );
  }

  /** Mistakes sheet: Wrong words + Correct words that still have notes (e.g. tashkeel). */
  get noteWords(): EvaluatedWord[] {
    return this.evaluatedWords.filter(
      (w) =>
        !w.token.isAyahMarker &&
        (w.status === 'wrong' || w.status === 'missing' || (w.notes?.length ?? 0) > 0),
    );
  }

  clearSignalrDevLog(): void {
    this.recitationHub.clearDevLog();
  }

  async copyDevLog(): Promise<void> {
    const text = this.devLogText || '';
    try {
      await navigator.clipboard.writeText(text);
      if (!this.copyToastShown) {
        this.toast.success('تم نسخ اللوج');
        this.copyToastShown = true;
        setTimeout(() => (this.copyToastShown = false), 1500);
      }
    } catch {
      this.toast.error('تعذر النسخ — حدّد النص يدوياً');
    }
  }

  trackTranscriptBlock(_index: number, block: TranscriptAyahBlock): string {
    return `${block.ayah.surahId}-${block.ayah.ayahNumber}`;
  }

  onWordClick(w: EvaluatedWord): void {
    // Detail for notes, wrong, missing, or any BE uiMessage (except plain Correct)
    const msg = (w.uiMessage || '').trim().toLowerCase();
    const hasIssue =
      (w.notes?.length ?? 0) > 0 ||
      w.status === 'wrong' ||
      w.status === 'missing' ||
      (msg.length > 0 && msg !== 'correct');
    if (hasIssue) {
      if (
        this.selectedNoteWord &&
        this.selectedNoteWord.token.id === w.token.id
      ) {
        this.selectedNoteWord = null;
        return;
      }
      this.selectedNoteWord = w;
      return;
    }
    this.selectedNoteWord = null;
  }

  openLoggerNote(w: EvaluatedWord, index: number): void {
    this.selectedLoggerNote = w;
    this.selectedLoggerNoteIndex = index;
  }

  closeLoggerNote(): void {
    this.selectedLoggerNote = null;
  }

  loggerNoteKind(w: EvaluatedWord): 'wrong' | 'warning' | 'missing' {
    if (w.status === 'wrong') return 'wrong';
    if (w.status === 'missing') return 'missing';
    return 'warning';
  }

  loggerNoteKindLabel(w: EvaluatedWord): string {
    const kind = this.loggerNoteKind(w);
    if (kind === 'wrong') return 'خطأ نطق';
    if (kind === 'missing') return 'كلمة متخطّاة';
    return 'تنبيه تشكيل';
  }

  /** Prefer BE `message` for list / tooltip; Arabic fallback for known cases. */
  loggerNoteShort(w: EvaluatedWord): string {
    const raw = (w.uiMessage || w.notes?.[0]?.message || '').trim();
    if (raw) {
      return this.explainNoteMessage(raw);
    }
    if (w.status === 'wrong') return 'الكلمة المنطوقة تختلف عن المتوقع';
    if (w.status === 'missing') return 'يبدو أن الكلمة لم تُنطق أو تم تخطيها';
    return 'اضغط لعرض التفاصيل';
  }

  /** Display string for tooltip / modal issue line — prefer BE message. */
  wordUiMessage(w: EvaluatedWord): string {
    return (w.uiMessage || w.notes?.[0]?.message || '').trim();
  }

  /** Larger Arabic explanation for backend note / message strings. */
  explainNoteMessage(message: string): string {
    const m = (message || '').trim().toLowerCase();
    if (!m) {
      return 'لا يوجد تفصيل إضافي من محرّك التقييم لهذه الكلمة.';
    }
    if (m === 'correct') {
      return 'نطق صحيح.';
    }
    if (m.includes('different word')) {
      return 'الكلمة التي نطقتها تختلف عن الكلمة المتوقعة في المصحف. راجع اللفظ المتوقع وأعد التلاوة بتمهل.';
    }
    if (m.includes('different harakah') || m.includes('harakah')) {
      return 'أصل الكلمة صحيح تقريباً، لكن هناك اختلاف في التشكيل (الحركات). حاول ضبط الفتحة والضمة والكسرة والسكون كما في المصحف.';
    }
    if (m.includes('missing tashkeel') || m.includes('tashkeel')) {
      return 'نقص في معلومات التشكيل المستلمة من التعرف الصوتي. هذا تنبيه فقط — راجع الحركات على الكلمة في المصحف.';
    }
    if (m.includes('minor form') || m.includes('soft')) {
      return 'فرق شكلي بسيط بين اللفظ والمرجع (مطابقة مرنة). النتيجة ما زالت صحيحة، والتنبيه للمراجعة فقط.';
    }
    if (m.includes('skipped') || m.includes('missed') || m.includes('missing')) {
      return 'يبدو أن هذه الكلمة لم تُنطق أو تم تخطيها أثناء التلاوة.';
    }
    if (m.includes('extra word')) {
      return 'كلمة زائدة عن النص المتوقع.';
    }
    return `تفاصيل الملاحظة: ${message}`;
  }

  clearWordNote(): void {
    this.selectedNoteWord = null;
  }

  getWordStatus(surahId: number, ayahNum: number, wordIndex: number): WordStatus {
    return this.findEvaluatedWord(surahId, ayahNum, wordIndex)?.status ?? 'pending';
  }

  wordHasNotes(surahId: number, ayahNum: number, wordIndex: number): boolean {
    return (this.findEvaluatedWord(surahId, ayahNum, wordIndex)?.notes?.length ?? 0) > 0;
  }

  isNoteOpen(surahId: number, ayahNum: number, wordIndex: number): boolean {
    const w = this.selectedNoteWord;
    return (
      !!w &&
      w.token.surahId === surahId &&
      w.token.ayahNumber === ayahNum &&
      w.token.wordIndex === wordIndex
    );
  }

  toggleWordNote(surahId: number, ayahNum: number, wordIndex: number): void {
    const w = this.findEvaluatedWord(surahId, ayahNum, wordIndex);
    if (!w) {
      this.selectedNoteWord = null;
      return;
    }
    this.onWordClick(w);
  }

  wordAriaLabel(
    surahId: number,
    ayahNum: number,
    wordIndex: number,
    text: string,
  ): string {
    const w = this.findEvaluatedWord(surahId, ayahNum, wordIndex);
    if (!w) return text;
    const msg = this.wordUiMessage(w);
    if (msg) return `${text} — ${msg}`;
    if (w.status === 'correct' && w.notes?.length) {
      return `${text} — صحيحة مع ملاحظة`;
    }
    if (w.status === 'correct') return `${text} — صحيحة`;
    if (w.status === 'wrong') return `${text} — خاطئة`;
    if (w.status === 'missing') return `${text} — متخطّاة`;
    if (w.status === 'current') return `${text} — الكلمة الحالية`;
    return text;
  }

  private findEvaluatedWord(
    surahId: number,
    ayahNum: number,
    wordIndex: number,
  ): EvaluatedWord | undefined {
    return this.evaluatedWords.find(
      (x) =>
        x.token.surahId === surahId &&
        x.token.ayahNumber === ayahNum &&
        x.token.wordIndex === wordIndex,
    );
  }

  private scrollRaf: number | null = null;

  private queueTranscriptScroll(): void {
    if (this.scrollRaf != null) cancelAnimationFrame(this.scrollRaf);
    this.scrollRaf = requestAnimationFrame(() => {
      this.scrollRaf = null;
      const el = this.transcriptScroll?.nativeElement;
      if (!el) return;
      const targetEl = el.querySelector('.mushaf-word--current') || el.querySelector('.mushaf-word--provisional');
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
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

