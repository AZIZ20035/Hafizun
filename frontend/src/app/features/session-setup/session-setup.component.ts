import { Component, OnInit, OnDestroy, HostListener, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { RecitationSessionService, SessionMode } from '../../core/services/recitation-session.service';
import { RecitationAudioService } from '../../core/services/recitation-audio.service';
import { RecitationApiError } from '../../core/services/recitation-api.service';
import { QuranDataService, Surah } from '../../core/services/quran-data.service';
import { ToastService } from '../../core/services/toast.service';
import { Subscription } from 'rxjs';

interface JuzItem {
  id: number;
  name: string;
  surahs: Surah[];
}

export type RevelationFilter = 'all' | 'مكية' | 'مدنية';

@Component({
  selector: 'app-session-setup',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './session-setup.component.html',
  styleUrl: './session-setup.component.css',
})
export class SessionSetupComponent implements OnInit, OnDestroy {
  Math = Math;

  @ViewChild('configModalRef') configModalRef?: ElementRef<HTMLElement>;
  @ViewChild('micCheckModalRef') micCheckModalRef?: ElementRef<HTMLElement>;

  showMicModal: boolean = false;
  micStatus: 'testing' | 'connected' | 'error' = 'testing';
  /** Backend REST + SignalR handshake status (runs on confirm) */
  hubStatus: 'idle' | 'connecting' | 'connected' | 'error' = 'idle';
  hubStatusMessage = '';
  volumeLevel: number = 0;
  volumeSub?: Subscription;
  isStartingSession = false;

  // View State
  activeTab: 'surah' | 'juz' = 'surah';
  searchQuery: string = '';
  revelationFilter: RevelationFilter = 'all';

  // Data
  surahs: Surah[] = [];
  filteredSurahs: Surah[] = [];
  juzs: JuzItem[] = [];
  filteredJuzs: JuzItem[] = [];
  selectedSurahId: number = 1;

  // Stats
  totalSurahsCount: number = 0;
  totalAyahsCount: number = 0;

  // Quick Action / Recently Recited
  recentSurah: Surah | null = null;

  // Modal State
  isConfigModalOpen: boolean = false;
  selectedModalSurah: Surah | null = null;
  isFullSurah: boolean = false;

  // Form State
  startAyah: number = 1;
  endAyah: number = 10;
  selectedMode: SessionMode = 'free';
  showText: boolean = true;

  // Selected Juz Drill-Down State
  selectedJuz: JuzItem | null = null;
  juzSurahs: Surah[] = [];
  loadingJuzSurahs: boolean = false;

  /** Hide surah/juz calligraphy until icon fonts are ready (avoids raw "surah001" flash) */
  calligraphyFontsReady = false;
  useCalligraphyGlyphs = false;

  selectJuz(juz: JuzItem): void {
    this.selectedJuz = juz;
    this.loadingJuzSurahs = true;
    this.quranDataService.getSurahsByJuzFromApi(juz.id).subscribe((surahs) => {
      this.juzSurahs = surahs && surahs.length > 0 ? surahs : juz.surahs;
      this.loadingJuzSurahs = false;
    });
  }

  clearSelectedJuz(): void {
    this.selectedJuz = null;
    this.juzSurahs = [];
  }

  getSelectedSurah(): Surah | undefined {
    return this.surahs.find((s) => s.id === this.selectedSurahId) || this.surahs[0];
  }

  onSurahSelect(id: number | string): void {
    this.selectedSurahId = Number(id);
    const surah = this.getSelectedSurah();
    if (surah) {
      this.startAyah = 1;
      this.endAyah = Math.min(10, surah.totalAyahs);
    }
  }

  toArabicDigits(num: number | string | undefined | null): string {
    if (num === null || num === undefined) return '';
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return num.toString().replace(/\d/g, (d) => arabicDigits[parseInt(d, 10)]);
  }

  getSurahIconGlyph(id: number): string {
    return `surah${id.toString().padStart(3, '0')}`;
  }

  getJuzIconGlyph(id: number): string {
    return `juz${id.toString().padStart(3, '0')}`;
  }

  constructor(
    public sessionService: RecitationSessionService,
    private audioService: RecitationAudioService,
    private quranDataService: QuranDataService,
    private router: Router,
    private toast: ToastService,
  ) {}

  ngOnInit(): void {
    void this.waitForCalligraphyFonts();

    // Load initial local Surahs database
    this.loadSurahsData(this.quranDataService.getAllSurahs());

    // Fetch live Surahs list from API endpoint /api/quran/surahs
    this.quranDataService.getSurahsFromApi().subscribe((surahs) => {
      if (surahs && surahs.length > 0) {
        this.loadSurahsData(surahs);
      }
      this.checkActiveConfig();
    });
  }

  private checkActiveConfig(): void {
    const config = this.sessionService.activeConfig;
    if (config && config.isLiveTask) {
      const matched = this.surahs.find(s => s.id === config.surahId);
      if (matched) {
        this.selectedModalSurah = matched;
        this.startAyah = config.startAyah;
        this.endAyah = config.endAyah;
        this.selectedMode = config.mode;
        this.showText = config.showText;
        this.openMicCheckModal();
      }
    }
  }

  /** Wait for Tarteel surah/juz icon fonts before revealing calligraphy glyphs. */
  private async waitForCalligraphyFonts(): Promise<void> {
    if (typeof document === 'undefined' || !document.fonts?.load) {
      this.useCalligraphyGlyphs = false;
      this.calligraphyFontsReady = true;
      return;
    }

    const tryLoad = async (): Promise<boolean> => {
      try {
        const [surahFaces, juzFaces] = await Promise.all([
          document.fonts.load('16px "surah-name-v2-icon"'),
          document.fonts.load('16px "common/quran-common"'),
        ]);
        await document.fonts.ready.catch(() => undefined);
        const surahOk =
          surahFaces.length > 0 ||
          !!document.fonts.check?.('16px "surah-name-v2-icon"');
        const juzOk =
          juzFaces.length > 0 ||
          !!document.fonts.check?.('16px "common/quran-common"');
        return surahOk && juzOk;
      } catch {
        return false;
      }
    };

    const maxAttempts = 4;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const ok = await tryLoad();
      if (ok) {
        this.useCalligraphyGlyphs = true;
        this.calligraphyFontsReady = true;
        return;
      }
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }

    // Last resort: still prefer glyphs if the face reports as available
    this.useCalligraphyGlyphs = !!document.fonts.check?.('16px "surah-name-v2-icon"');
    this.calligraphyFontsReady = true;
  }

  private loadSurahsData(surahs: Surah[]): void {
    this.surahs = surahs;
    this.totalSurahsCount = this.surahs.length;
    this.totalAyahsCount = this.surahs.reduce((acc, s) => acc + s.totalAyahs, 0);
    this.recentSurah = this.quranDataService.getSurahById(67) || this.surahs[0] || null;
    this.filteredSurahs = [...this.surahs];
    this.buildJuzsList();
  }

  /** When true, leave the shared mic running for tarteel handoff. */
  private handoffMicToSession = false;

  ngOnDestroy(): void {
    if (this.configModalRef?.nativeElement && this.configModalRef.nativeElement.parentNode === document.body) {
      document.body.removeChild(this.configModalRef.nativeElement);
    }
    if (this.micCheckModalRef?.nativeElement && this.micCheckModalRef.nativeElement.parentNode === document.body) {
      document.body.removeChild(this.micCheckModalRef.nativeElement);
    }
    if (this.volumeSub) {
      this.volumeSub.unsubscribe();
    }
    // Do not kill the mic after a successful handoff to the live session
    if (!this.handoffMicToSession) {
      this.audioService.stopRecording();
    }
    document.body.style.overflow = '';
    document.body.classList.remove('modal-open');
  }

  trackBySurah(index: number, surah: Surah): number {
    return surah.id;
  }

  trackByJuz(index: number, juz: JuzItem): number {
    return juz.id;
  }

  buildJuzsList(): void {
    const builtJuzs: JuzItem[] = [];
    for (let juzId = 1; juzId <= 30; juzId++) {
      const surahsInJuz = this.surahs.filter((s) => s.juz === juzId);
      builtJuzs.push({
        id: juzId,
        name: `الجزء ${this.arabicNumber(juzId)}`,
        surahs: surahsInJuz
      });
    }

    this.juzs = builtJuzs;
    this.filteredJuzs = [...this.juzs];
  }

  arabicNumber(num: number): string {
    const arabicNumbers = [
      'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 
      'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر', 'التاسع عشر', 'العشرون',
      'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون', 'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون', 'التاسع والعشرون', 'الثلاثون'
    ];
    return arabicNumbers[num - 1] || num.toString();
  }

  setActiveTab(tab: 'surah' | 'juz'): void {
    this.activeTab = tab;
    this.clearSelectedJuz();
    this.onSearchChange();
  }

  setRevelationFilter(filter: RevelationFilter): void {
    this.revelationFilter = filter;
    this.onSearchChange();
  }

  onSearchChange(): void {
    const q = this.searchQuery.trim().toLowerCase();
    
    if (this.activeTab === 'surah') {
      this.filteredSurahs = this.surahs.filter((s) => {
        const matchesQuery = !q || s.nameArabic.includes(q) || s.nameEnglish.toLowerCase().includes(q) || s.id.toString() === q;
        const matchesFilter = this.revelationFilter === 'all' || s.revelationType === this.revelationFilter;
        return matchesQuery && matchesFilter;
      });
    } else {
      if (!q) {
        this.filteredJuzs = [...this.juzs];
        return;
      }
      this.filteredJuzs = this.juzs.filter(
        (j) => j.name.includes(q) || j.id.toString() === q
      );
    }
  }

  quickStartSurah(surah: Surah): void {
    this.openConfigModal(surah);
  }

  // --- Modal Logic ---

  openConfigModal(surah: Surah | any): void {
    this.selectedModalSurah = surah;
    
    // Default to the specific range of the Surah (or Juz Surah range if provided)
    const defaultStart = surah.startAyah || 1;
    const defaultEnd = surah.endAyah || surah.totalAyahs;

    this.startAyah = defaultStart;
    this.endAyah = defaultEnd;
    this.isFullSurah = (defaultStart === 1 && defaultEnd === surah.totalAyahs);
    this.isConfigModalOpen = true;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');

    setTimeout(() => {
      if (this.configModalRef?.nativeElement && this.configModalRef.nativeElement.parentNode !== document.body) {
        document.body.appendChild(this.configModalRef.nativeElement);
      }
    }, 0);
  }

  closeConfigModal(resetSurah: boolean = true): void {
    if (this.configModalRef?.nativeElement && this.configModalRef.nativeElement.parentNode === document.body) {
      document.body.removeChild(this.configModalRef.nativeElement);
    }
    this.isConfigModalOpen = false;
    if (resetSurah) {
      this.selectedModalSurah = null;
    }
    document.body.style.overflow = '';
    document.body.classList.remove('modal-open');
  }

  toggleFullSurah(): void {
    this.isFullSurah = !this.isFullSurah;
    if (this.isFullSurah && this.selectedModalSurah) {
      this.startAyah = 1;
      this.endAyah = this.selectedModalSurah.totalAyahs;
    }
  }

  incrementStartAyah(): void {
    if (this.selectedModalSurah && this.startAyah < this.selectedModalSurah.totalAyahs) {
      this.startAyah++;
      this.onAyahInputChange();
    }
  }

  decrementStartAyah(): void {
    if (this.startAyah > 1) {
      this.startAyah--;
      this.onAyahInputChange();
    }
  }

  incrementEndAyah(): void {
    if (this.selectedModalSurah && this.endAyah < this.selectedModalSurah.totalAyahs) {
      this.endAyah++;
      this.onAyahInputChange();
    }
  }

  decrementEndAyah(): void {
    if (this.endAyah > 1) {
      this.endAyah--;
      this.onAyahInputChange();
    }
  }

  @HostListener('document:keydown.escape', ['$event'])
  onKeydownHandler(event: KeyboardEvent) {
    if (this.isConfigModalOpen) {
      this.closeConfigModal();
    }
    if (this.showMicModal) {
      this.closeMicCheckModal();
    }
  }

  setMode(mode: SessionMode): void {
    this.selectedMode = mode;
  }

  get estimatedDuration(): string {
    const totalSelected = (this.endAyah - this.startAyah) + 1;
    if (totalSelected <= 0) return '0 دقيقة';
    
    const totalSeconds = totalSelected * 12;
    const minutes = Math.floor(totalSeconds / 60);
    
    if (minutes === 0) return 'أقل من دقيقة';
    if (minutes === 1) return 'دقيقة واحدة';
    if (minutes === 2) return 'دقيقتان';
    if (minutes <= 10) return `${minutes} دقائق`;
    return `${minutes} دقيقة`;
  }

  onAyahInputChange(): void {
    if (this.selectedModalSurah) {
      this.isFullSurah = (this.startAyah === 1 && this.endAyah === this.selectedModalSurah.totalAyahs);
    }
  }

  applyAyahPreset(type: 'full' | 'first10' | 'first20' | 'firstHalf' | 'secondHalf'): void {
    if (!this.selectedModalSurah) return;
    const total = this.selectedModalSurah.totalAyahs;

    switch (type) {
      case 'full':
        this.startAyah = 1;
        this.endAyah = total;
        this.isFullSurah = true;
        break;
      case 'first10':
        this.startAyah = 1;
        this.endAyah = Math.min(10, total);
        this.isFullSurah = (this.endAyah === total);
        break;
      case 'first20':
        this.startAyah = 1;
        this.endAyah = Math.min(20, total);
        this.isFullSurah = (this.endAyah === total);
        break;
      case 'firstHalf':
        this.startAyah = 1;
        this.endAyah = Math.ceil(total / 2);
        this.isFullSurah = false;
        break;
      case 'secondHalf':
        this.startAyah = Math.min(total, Math.ceil(total / 2) + 1);
        this.endAyah = total;
        this.isFullSurah = false;
        break;
    }
  }

  get currentSurahMaxAyahs(): number {
    return this.selectedModalSurah?.totalAyahs || 30;
  }

  get ayahValidationError(): string | null {
    const max = this.currentSurahMaxAyahs;
    if (this.startAyah === null || this.startAyah === undefined || isNaN(this.startAyah) || this.startAyah < 1) {
      return 'بداية الآيات يجب أن تكون 1 على الأقل';
    }
    if (this.startAyah > max) {
      return `آية البداية (${this.startAyah}) تتجاوز إجمالي آيات السورة (${max})`;
    }
    if (this.endAyah === null || this.endAyah === undefined || isNaN(this.endAyah) || this.endAyah < 1) {
      return 'نهاية الآيات يجب أن تكون 1 على الأقل';
    }
    if (this.endAyah > max) {
      return `آية النهاية (${this.endAyah}) تتجاوز إجمالي آيات السورة (${max})`;
    }
    if (this.startAyah > this.endAyah) {
      return `آية البداية (${this.startAyah}) يجب أن تكون أقل من أو تساوي آية النهاية (${this.endAyah})`;
    }
    return null;
  }

  get isValidRange(): boolean {
    if (this.sessionService.activeConfig?.isLiveTask) {
      return true;
    }
    return this.ayahValidationError === null;
  }

  startSession(): void {
    if (!this.selectedModalSurah || !this.isValidRange) return;
    this.closeConfigModal(false);
    this.openMicCheckModal();
  }

  // --- Mic Check & Session Review Portal ---

  async openMicCheckModal(): Promise<void> {
    this.showMicModal = true;
    this.micStatus = 'testing';
    this.hubStatus = 'idle';
    this.hubStatusMessage = '';
    this.isStartingSession = false;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');

    setTimeout(() => {
      if (this.micCheckModalRef?.nativeElement && this.micCheckModalRef.nativeElement.parentNode !== document.body) {
        document.body.appendChild(this.micCheckModalRef.nativeElement);
      }
    }, 0);

    if (this.volumeSub) this.volumeSub.unsubscribe();
    this.volumeSub = this.audioService.volumeLevel$.subscribe((v) => {
      this.volumeLevel = v;
      if (v > 4 && this.micStatus === 'testing') {
        this.micStatus = 'connected';
      }
    });

    const success = await this.audioService.startRecording();
    if (success) {
      this.micStatus = 'connected';
    } else {
      this.micStatus = 'error';
    }
  }

  closeMicCheckModal(options?: { keepMic?: boolean }): void {
    if (this.micCheckModalRef?.nativeElement && this.micCheckModalRef.nativeElement.parentNode === document.body) {
      document.body.removeChild(this.micCheckModalRef.nativeElement);
    }
    if (!options?.keepMic) {
      this.audioService.stopRecording();
    }
    if (this.volumeSub) {
      this.volumeSub.unsubscribe();
    }
    this.showMicModal = false;
    this.selectedModalSurah = null;
    document.body.style.overflow = '';
    document.body.classList.remove('modal-open');
  }

  async confirmAndStartRecitation(): Promise<void> {
    const targetSurah = this.selectedModalSurah || this.getSelectedSurah();
    if (!targetSurah || !this.isValidRange || this.isStartingSession) return;

    this.isStartingSession = true;
    this.hubStatus = 'connecting';
    this.hubStatusMessage = 'جاري بدء الجلسة والاتصال بالخادم...';

    try {
      const config = this.sessionService.activeConfig;

      await this.sessionService.startLiveSession({
        surahId: targetSurah.id,
        startAyah: this.startAyah,
        endAyah: this.endAyah,
        mode: this.selectedMode,
        showText: this.showText,
        isLiveTask: config?.isLiveTask,
        taskId: config?.taskId,
        taskType: config?.taskType
      });

      this.hubStatus = 'connected';
      this.hubStatusMessage = 'تم الاتصال بالجلسة بنجاح';
      this.toast.success('تم الاتصال بالجلسة بنجاح. جاري فتح التلاوة...', { durationMs: 2500 });

      // Brief moment so the user sees the success state on the modal
      await new Promise((r) => setTimeout(r, 450));

      // Keep the shared mic alive — tarteel continues the same MediaStream
      this.handoffMicToSession = true;
      this.closeMicCheckModal({ keepMic: true });
      const root = document.documentElement;
      if (!document.fullscreenElement && root.requestFullscreen) {
        void root.requestFullscreen().catch(() => undefined);
      }
      await this.router.navigate(['/session']);
    } catch (err) {
      const apiErr = RecitationApiError.fromHttp(err);
      this.hubStatus = 'error';
      this.hubStatusMessage = apiErr.message;
      this.toast.error(apiErr.message, { durationMs: 5500 });
    } finally {
      this.isStartingSession = false;
    }
  }
}
