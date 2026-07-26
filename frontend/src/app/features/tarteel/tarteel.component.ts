import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import {
  EvaluatedWord,
  RecitationSessionService,
  SessionConfig,
  SessionSummaryStats,
} from '../../core/services/recitation-session.service';
import { RecitationAudioService } from '../../core/services/recitation-audio.service';
import { QuranAyahData, QuranDataService, Surah } from '../../core/services/quran-data.service';

@Component({
  selector: 'app-tarteel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './tarteel.component.html',
})
export class TarteelComponent implements OnInit, OnDestroy {
  Math = Math;
  activeConfig: SessionConfig | null = null;
  activeSurah: Surah | undefined = undefined;
  ayahs: QuranAyahData[] = [];
  evaluatedWords: EvaluatedWord[] = [];
  currentIndex: number = 0;

  isLive: boolean = false;
  isPaused: boolean = false;
  isCompleted: boolean = false;

  elapsedSeconds: number = 0;
  volumeLevel: number = 0;
  liveTranscript: string = '';

  summaryStats: SessionSummaryStats | null = null;

  private subs = new Subscription();

  constructor(
    public sessionService: RecitationSessionService,
    public audioService: RecitationAudioService,
    private quranDataService: QuranDataService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.subs.add(
      this.sessionService.activeConfig$.subscribe((config) => {
        if (!config) {
          this.sessionService.startSession({
            surahId: 67,
            startAyah: 1,
            endAyah: 5,
            mode: 'free',
            showText: true,
          });
          return;
        }
        this.activeConfig = config;
        this.activeSurah = this.quranDataService.getSurahById(config.surahId);
      })
    );

    this.subs.add(
      this.sessionService.ayahs$.subscribe((a) => (this.ayahs = a))
    );

    this.subs.add(
      this.sessionService.evaluatedWords$.subscribe((w) => (this.evaluatedWords = w))
    );

    this.subs.add(
      this.sessionService.currentIndex$.subscribe((idx) => (this.currentIndex = idx))
    );

    this.subs.add(
      this.sessionService.isLive$.subscribe((l) => (this.isLive = l))
    );

    this.subs.add(
      this.sessionService.isPaused$.subscribe((p) => (this.isPaused = p))
    );

    this.subs.add(
      this.sessionService.isCompleted$.subscribe((c) => (this.isCompleted = c))
    );

    this.subs.add(
      this.sessionService.elapsedTime$.subscribe((t) => (this.elapsedSeconds = t))
    );

    this.subs.add(
      this.sessionService.liveTranscript$.subscribe((t) => (this.liveTranscript = t))
    );

    this.subs.add(
      this.audioService.volumeLevel$.subscribe((v) => (this.volumeLevel = v))
    );

    this.audioService.startRecording();
  }

  ngOnDestroy(): void {
    this.audioService.stopRecording();
    this.subs.unsubscribe();
  }

  toggleRecording(): void {
    if (this.isPaused) {
      this.sessionService.resumeSession();
      this.audioService.startRecording();
    } else {
      this.sessionService.pauseSession();
      this.audioService.stopRecording();
    }
  }

  toggleTextVisibility(): void {
    this.sessionService.toggleShowText();
  }

  finishSession(): void {
    this.summaryStats = this.sessionService.endSession();
    this.audioService.stopRecording();
  }

  restartSession(): void {
    if (this.activeConfig) {
      this.sessionService.startSession(this.activeConfig);
      this.audioService.startRecording();
      this.summaryStats = null;
    }
  }

  goToSetup(): void {
    this.audioService.stopRecording();
    this.router.navigate(['/app/session-setup']);
  }

  formatTimer(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  getAccuracyScore(): number {
    if (!this.evaluatedWords.length) return 100;
    const evaluated = this.evaluatedWords.filter((w) => w.status !== 'pending' && w.status !== 'current');
    if (!evaluated.length) return 100;
    const correct = evaluated.filter((w) => w.status === 'correct').length;
    return Math.round((correct / evaluated.length) * 100);
  }

  getEvaluatedWord(surahId: number, ayahNum: number, wordIndex: number): EvaluatedWord | undefined {
    return this.evaluatedWords.find(
      (w) =>
        w.token.surahId === surahId &&
        w.token.ayahNumber === ayahNum &&
        w.token.wordIndex === wordIndex
    );
  }

  getWordClass(surahId: number, ayahNum: number, wordIndex: number): Record<string, boolean> {
    const evalW = this.getEvaluatedWord(surahId, ayahNum, wordIndex);
    const showText = this.activeConfig?.showText ?? true;
    const status = evalW?.status || 'pending';

    return {
      'opacity-30 blur-sm': !showText && status === 'pending',
      'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40': status === 'correct',
      'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40': status === 'wrong',
      'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40': status === 'missing',
      'bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-500/40': status === 'extra',
      'ring-2 ring-gold-500 bg-gold-500/15 theme-text font-extrabold': status === 'current',
      'theme-text': status === 'pending',
    };
  }
}
