import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnInit,
  computed,
  signal,
  inject,
  HostListener
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { of, forkJoin } from 'rxjs';
import { catchError } from 'rxjs/operators';
import {
  RecitationResultDto,
  RecitationWordResultDto,
  SessionReportDto,
  TaskRecitationResultData,
  ReviewType
} from '../../models/plan.models';
import { ThemeService } from '@core/services/theme.service';
import { QuranDataService } from '@core/services/quran-data.service';
import { MutashabihatService } from '../../services/mutashabihat.service';

export interface GroupedAyahWords {
  surahNumber: number;
  surahNameArabic: string;
  ayahNumber: number;
  pageNumber: number;
  words: RecitationWordResultDto[];
  hasMistakes: boolean;
}

export interface GroupedPageWords {
  pageNumber: number;
  ayahs: GroupedAyahWords[];
}

@Component({
  selector: 'app-completed-session-view',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './completed-session-view.component.html',
  styleUrl: './completed-session-view.component.css'
})
export class CompletedSessionViewComponent implements OnInit {
  readonly themeService = inject(ThemeService);
  private readonly quranDataService = inject(QuranDataService);
  private readonly mutashabihatService = inject(MutashabihatService);

  @Input() sessionType: 'memorization' | 'near-review' | 'far-review' = 'memorization';
  @Input() title = '';
  @Input() planName = '';
  @Input() planId = '';
  @Input() orderIndex = 1;
  @Input() pageNumbers: number[] = [];
  @Input() surahsText = '';
  @Input() completedAt: string | null = null;
  @Input() recitationResult: RecitationResultDto | null = null;
  @Input() report: SessionReportDto | null = null;
  @Input() historicalMistakesCount = 0;
  @Input() mutashabihatPhrases: any[] = [];
  @Input() taskResultData: TaskRecitationResultData | null = null;
  @Input() isLoadingResult = false;

  @Output() backToPlan = new EventEmitter<void>();

  // Active Tab
  activeTab: 'overview' | 'words' | 'comparison' | 'mutashabihat' = 'overview';

  // Lazy Mutashabihat State
  isLoadingMutashabihat = false;
  internalMutashabihatList: any[] = [];
  hasLoadedMutashabihat = false;
  mutashabihatLoadError: string | null = null;

  // Selected word for inspection modal
  selectedWord: RecitationWordResultDto | null = null;

  // Search in mutashabihat
  mutashabihatSearch = '';

  isFullscreen = false;

  // ─── Effective Unified Getters ───────────────────────────────────────────────

  get effectiveRecitationResult(): RecitationResultDto | null {
    if (this.taskResultData?.recitationResult) {
      return {
        ...this.taskResultData.recitationResult,
        wordResults: this.taskResultData.wordResults || this.taskResultData.recitationResult.wordResults || []
      };
    }
    return this.recitationResult;
  }

  get effectiveReport(): SessionReportDto | null {
    return (
      this.effectiveRecitationResult?.report ||
      this.taskResultData?.report ||
      (this.taskResultData as any)?.latestReport ||
      this.report
    );
  }

  get effectivePages(): number[] {
    if (this.taskResultData?.pages && this.taskResultData.pages.length > 0) {
      return this.taskResultData.pages;
    }
    return this.pageNumbers;
  }

  get effectiveCompletedAt(): string | null {
    return this.taskResultData?.taskCompletedAt || this.completedAt;
  }

  get effectivePlanName(): string {
    return this.taskResultData?.planTitle || this.planName;
  }

  get effectiveWords(): RecitationWordResultDto[] {
    return this.taskResultData?.wordResults || this.recitationResult?.wordResults || [];
  }

  ngOnInit(): void {
    if (typeof document !== 'undefined') {
      const doc = document as any;
      this.isFullscreen = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement);
    }
  }

  @HostListener('document:fullscreenchange', ['$event'])
  @HostListener('document:webkitfullscreenchange', ['$event'])
  @HostListener('document:msfullscreenchange', ['$event'])
  onFullscreenChange(): void {
    if (typeof document !== 'undefined') {
      const doc = document as any;
      this.isFullscreen = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement);
    }
  }

  async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        this.isFullscreen = false;
      } else {
        await document.documentElement.requestFullscreen();
        this.isFullscreen = true;
      }
    } catch {
      this.isFullscreen = false;
    }
  }

  // ─── Tab Navigation & Lazy Loading ──────────────────────────────────────────

  selectTab(tab: 'overview' | 'words' | 'comparison' | 'mutashabihat'): void {
    this.activeTab = tab;
    if (tab === 'mutashabihat') {
      this.ensureMutashabihatLoaded();
    }
  }

  ensureMutashabihatLoaded(): void {
    if (this.hasLoadedMutashabihat || (this.mutashabihatPhrases && this.mutashabihatPhrases.length > 0) || this.isLoadingMutashabihat) {
      return;
    }
    const pages = this.effectivePages;
    if (!pages || pages.length === 0) return;

    this.isLoadingMutashabihat = true;
    this.mutashabihatLoadError = null;

    const requests = pages.map((pageNum) =>
      this.mutashabihatService.getPageMutashabihat(pageNum).pipe(
        catchError((err) => {
          console.warn(`Failed to fetch mutashabihat for page ${pageNum}:`, err);
          return of(null);
        })
      )
    );

    forkJoin(requests).subscribe({
      next: (responses) => {
        const allFlat: any[] = [];
        pages.forEach((pageNum, idx) => {
          const res = responses[idx];
          const isSuccess = res && ((res as any).isSuccess ?? (res as any).success);
          const data = isSuccess ? (res as any).data : null;
          if (data && data.ayahs) {
            for (const ayah of data.ayahs) {
              if (ayah.phrases && ayah.phrases.length > 0) {
                for (const phrase of ayah.phrases) {
                  allFlat.push({
                    phrase,
                    surahNameArabic: ayah.surahNameArabic,
                    surahNumber: ayah.surahNumber,
                    ayahNumber: ayah.ayahNumber,
                    ayahTextArabic: ayah.ayahTextArabic,
                    pageNumber: pageNum,
                  });
                }
              }
            }
          }
        });
        this.internalMutashabihatList = allFlat;
        this.hasLoadedMutashabihat = true;
        this.isLoadingMutashabihat = false;
      },
      error: () => {
        this.isLoadingMutashabihat = false;
        this.mutashabihatLoadError = 'تعذر تحميل بيانات المتشابهات اللفظية.';
      }
    });
  }

  get allMutashabihat(): any[] {
    if (this.mutashabihatPhrases && this.mutashabihatPhrases.length > 0) {
      return this.mutashabihatPhrases;
    }
    return this.internalMutashabihatList;
  }

  // ─── Computed Metrics ────────────────────────────────────────────────────────

  get isReviewSession(): boolean {
    return this.sessionType === 'near-review' || this.sessionType === 'far-review';
  }

  get sessionTypeLabel(): string {
    if (this.sessionType === 'far-review') return 'مهمة مراجعة بعيدة';
    if (this.sessionType === 'near-review') return 'مهمة مراجعة قريبة';
    return 'جلسة حفظ جديد';
  }

  get accuracyPercentage(): number | null {
    if (this.effectiveRecitationResult?.accuracyPercentage !== undefined && this.effectiveRecitationResult?.accuracyPercentage !== null) {
      return Math.round(this.effectiveRecitationResult.accuracyPercentage);
    }
    return null;
  }

  get masteryRating(): { label: string; tagClass: string; desc: string } | null {
    const acc = this.accuracyPercentage;
    if (acc === null) return null;
    if (acc >= 95) {
      return {
        label: 'ممتاز ومتقن',
        tagClass: 'rating-excellent',
        desc: 'أداء صوتي متميز مع التزام دقيق بألفاظ وحركات المصحف الشريف.'
      };
    }
    if (acc >= 85) {
      return {
        label: 'جيد جداً',
        tagClass: 'rating-very-good',
        desc: 'حفظ متماسك ومتقن مع بعض الملاحظات البسيطة التي يسهل تداركها.'
      };
    }
    if (acc >= 75) {
      return {
        label: 'جيد — يحتاج تثبيتاً',
        tagClass: 'rating-good',
        desc: 'تم إنجاز التسميع بنجاح، يُنصح بإعادة مراجعة المواضع المسجلة.'
      };
    }
    return {
      label: 'يحتاج تركيزاً ومراجعة',
      tagClass: 'rating-needs-work',
      desc: 'تم رصد عدد من التنبيهات، احرص على تكرار الآيات وتثبيتها.'
    };
  }

  get hasRecitationData(): boolean {
    return !!this.effectiveRecitationResult && (
      (this.effectiveRecitationResult.totalWords || 0) > 0 ||
      this.effectiveWords.length > 0 ||
      this.effectiveRecitationResult.accuracyPercentage !== undefined
    );
  }

  get formattedDuration(): string | null {
    if (this.effectiveRecitationResult?.durationSeconds === undefined || this.effectiveRecitationResult?.durationSeconds === null) {
      return null;
    }
    const sec = Math.round(this.effectiveRecitationResult.durationSeconds);
    if (sec <= 0) return 'أقل من ثانية';
    if (sec < 60) {
      return `${this.toArabicDigits(sec)} ثانية`;
    }
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    if (s === 0) {
      return `${this.toArabicDigits(m)} دقيقة`;
    }
    return `${this.toArabicDigits(m)} دقيقة و ${this.toArabicDigits(s)} ثانية`;
  }

  get totalWordsCount(): number {
    return this.effectiveRecitationResult?.totalWords || this.effectiveWords.length || 0;
  }

  get correctWordsCount(): number {
    return this.effectiveRecitationResult?.correctWords || this.effectiveWords.filter(w => w.status === 1).length;
  }

  get mistakesCount(): number {
    return this.effectiveRecitationResult?.mistakeCount || this.effectiveWords.filter(w => w.status === 2 || w.status === 3 || w.status === 4).length;
  }

  get wrongWordsCount(): number {
    return this.effectiveWords.filter(w => w.status === 2).length;
  }

  get missingWordsCount(): number {
    return this.effectiveWords.filter(w => w.status === 3).length;
  }

  // ─── Before vs After Comparison (Review Tasks) ──────────────────────────────

  get beforeMistakes(): number {
    return this.historicalMistakesCount || 0;
  }

  get afterMistakes(): number {
    return this.mistakesCount;
  }

  get fixedMistakesCount(): number {
    return Math.max(0, this.beforeMistakes - this.afterMistakes);
  }

  get improvementPercentage(): number | null {
    if (this.beforeMistakes === 0) return null;
    const rate = Math.round((this.fixedMistakesCount / this.beforeMistakes) * 100);
    return Math.min(100, Math.max(0, rate));
  }

  /** 'improved' = fewer mistakes now, 'regressed' = more mistakes now, 'equal' = same */
  get comparisonStatus(): 'improved' | 'regressed' | 'equal' {
    if (this.afterMistakes < this.beforeMistakes) return 'improved';
    if (this.afterMistakes > this.beforeMistakes) return 'regressed';
    return 'equal';
  }

  /** How many NEW mistakes appeared beyond the historical count (regression case) */
  get newMistakesCount(): number {
    return Math.max(0, this.afterMistakes - this.beforeMistakes);
  }

  /** Percentage increase in mistakes (regression case) */
  get regressionPercentage(): number | null {
    if (this.beforeMistakes === 0) return null;
    const rate = Math.round((this.newMistakesCount / this.beforeMistakes) * 100);
    return Math.min(rate, 999);
  }

  /** Dynamic remediation title based on comparison result */
  get remediationTitle(): string {
    switch (this.comparisonStatus) {
      case 'improved':
        return `تم تثبيت ${this.toArabicDigits(this.fixedMistakesCount)} موضع بنجاح`;
      case 'regressed':
        return `زادت الأخطاء بمقدار ${this.toArabicDigits(this.newMistakesCount)} موضع`;
      case 'equal':
        return 'لم يتغير عدد الأخطاء عن السابق';
    }
  }

  /** Dynamic remediation description based on comparison result */
  get remediationDescription(): string {
    switch (this.comparisonStatus) {
      case 'improved':
        return 'أظهرت تلاوتك في هذه الجلسة ثباتاً ممتازاً وتجاوزاً لمعظم المواضع الصعبة السابقة. استمر على هذا النهج لضمان بقاء الحفظ راسخاً.';
      case 'regressed':
        return 'تحتاج هذه المواضع إلى مراجعة إضافية. حاول تكرار التلاوة مع التركيز على المواضع التي تكررت فيها الأخطاء لتثبيت الحفظ.';
      case 'equal':
        return 'عدد الأخطاء لم يتغير بين الجلسة السابقة وهذه الجلسة. راجع المواضع المحددة لتحسين مستوى الإتقان.';
    }
  }

  // ─── Grouped Words Stream for Mushaf Layout ──────────────────────────────────

  get groupedPageWords(): GroupedPageWords[] {
    const rawWords = this.effectiveWords;
    if (!rawWords.length) return [];

    const pagesMap = new Map<number, Map<number, RecitationWordResultDto[]>>();

    for (const w of rawWords) {
      const page = w.pageNumber || 1;
      const ayah = w.ayahNumber || 1;

      if (!pagesMap.has(page)) {
        pagesMap.set(page, new Map());
      }
      const pageAyahs = pagesMap.get(page)!;
      if (!pageAyahs.has(ayah)) {
        pageAyahs.set(ayah, []);
      }
      pageAyahs.get(ayah)!.push(w);
    }

    const result: GroupedPageWords[] = [];

    pagesMap.forEach((ayahsMap, pageNumber) => {
      const ayahsList: GroupedAyahWords[] = [];

      ayahsMap.forEach((words, ayahNumber) => {
        const surahNum = words[0]?.surahNumber || 1;
        const surahNameFromBackend = words[0]?.surahName;
        const surah = this.quranDataService.getSurahById(surahNum);
        const surahNameArabic = surahNameFromBackend || surah?.nameArabic || `سورة ${surahNum}`;
        const hasMistakes = words.some(w => w.status === 2 || w.status === 3 || w.status === 4);

        // Sort words by wordNumber
        words.sort((a, b) => a.wordNumber - b.wordNumber);

        ayahsList.push({
          surahNumber: surahNum,
          surahNameArabic,
          ayahNumber,
          pageNumber,
          words,
          hasMistakes
        });
      });

      ayahsList.sort((a, b) => a.ayahNumber - b.ayahNumber);
      result.push({
        pageNumber,
        ayahs: ayahsList
      });
    });

    result.sort((a, b) => a.pageNumber - b.pageNumber);
    return result;
  }

  // ─── Filtered Mutashabihat ──────────────────────────────────────────────────

  getPhraseText(item: any): string {
    if (!item) return '';
    if (typeof item === 'string') return item;
    if (item.phrase) {
      if (typeof item.phrase === 'string') return item.phrase;
      if (item.phrase.phraseTextArabic) return item.phrase.phraseTextArabic;
      if (item.phrase.phrase?.phraseTextArabic) return item.phrase.phrase.phraseTextArabic;
      if (item.phrase.sourcePhraseTextArabic) return item.phrase.sourcePhraseTextArabic;
    }
    if (item.phraseTextArabic) return item.phraseTextArabic;
    if (item.ayahTextArabic) return item.ayahTextArabic;
    if (item.text) return item.text;
    return '';
  }

  getSimilarOccurrences(item: any): any[] {
    if (!item) return [];
    if (item.phrase?.similarOccurrences && Array.isArray(item.phrase.similarOccurrences)) {
      return item.phrase.similarOccurrences;
    }
    if (item.phrase?.phrase?.similarOccurrences && Array.isArray(item.phrase.phrase.similarOccurrences)) {
      return item.phrase.phrase.similarOccurrences;
    }
    if (item.similarOccurrences && Array.isArray(item.similarOccurrences)) {
      return item.similarOccurrences;
    }
    return [];
  }

  get filteredMutashabihat(): any[] {
    const list = this.allMutashabihat;
    if (!list || !list.length) return [];
    const q = this.mutashabihatSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(item => {
      const phrase = this.getPhraseText(item).toLowerCase();
      const surahs = (item.surahNameArabic || item.surahNames || item.surahName || '').toLowerCase();
      const ayah = (item.ayahTextArabic || '').toLowerCase();
      return phrase.includes(q) || surahs.includes(q) || ayah.includes(q);
    });
  }

  // ─── Modal Inspection ────────────────────────────────────────────────────────

  openWordDetail(word: RecitationWordResultDto): void {
    this.selectedWord = word;
  }

  closeWordDetail(): void {
    this.selectedWord = null;
  }

  getWordStatusLabel(status: number): { label: string; badgeClass: string; desc: string } {
    if (status === 1) {
      return { label: 'صحيحة ومتقنة', badgeClass: 'status-badge-correct', desc: 'تم نطق الكلمة بحركاتها ورسمها الصحيح.' };
    }
    if (status === 2) {
      return { label: 'خطأ في النطق / التشكيل', badgeClass: 'status-badge-wrong', desc: 'اللفظ المنطوق يختلف عن الكلمة أو الحركات المعتمدة في المصحف.' };
    }
    if (status === 3) {
      return { label: 'كلمة متخطّاة', badgeClass: 'status-badge-missing', desc: 'لم يتم التعرف على نطق الكلمة أو تم تخطيها أثناء التلاوة.' };
    }
    if (status === 4) {
      return { label: 'كلمة زائدة', badgeClass: 'status-badge-extra', desc: 'تم نطق كلمة زائدة غير موجودة في هذا الموضع.' };
    }
    return { label: 'تنبيه', badgeClass: 'status-badge-neutral', desc: 'ملاحظة عامة على التلاوة.' };
  }

  // ─── Utility Formatters ─────────────────────────────────────────────────────

  toArabicDigits(val: number | string | undefined | null): string {
    if (val === null || val === undefined) return '';
    return String(val).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }

  get formattedCompletedDate(): string {
    const rawDate = this.effectiveCompletedAt;
    if (!rawDate) return 'اليوم';
    const d = new Date(rawDate);
    if (isNaN(d.getTime())) return 'مكتملة';
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        timeZone: 'Africa/Cairo',
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      }).format(d);
    } catch {
      return d.toLocaleDateString('ar-EG');
    }
  }

  get pageRangeLabel(): string {
    const pages = this.effectivePages;
    if (!pages || pages.length === 0) return '';
    const min = Math.min(...pages);
    const max = Math.max(...pages);
    if (min === max) return `صفحة ${this.toArabicDigits(min)}`;
    return `من صفحة ${this.toArabicDigits(min)} إلى ${this.toArabicDigits(max)}`;
  }
}
