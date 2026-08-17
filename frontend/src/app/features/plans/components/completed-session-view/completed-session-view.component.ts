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
import {
  RecitationResultDto,
  RecitationWordResultDto,
  SessionReportDto,
  TaskRecitationResultData,
  ReviewType
} from '../../models/plan.models';
import { ThemeService } from '@core/services/theme.service';
import { QuranDataService } from '@core/services/quran-data.service';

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

  @Output() backToPlan = new EventEmitter<void>();

  // Active Tab
  activeTab: 'overview' | 'words' | 'comparison' | 'mutashabihat' = 'overview';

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
      this.taskResultData?.latestReport ||
      this.taskResultData?.reports?.[0] ||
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

  // ─── Computed Metrics ────────────────────────────────────────────────────────

  get isReviewSession(): boolean {
    return this.sessionType === 'near-review' || this.sessionType === 'far-review';
  }

  get sessionTypeLabel(): string {
    if (this.sessionType === 'far-review') return 'مهمة مراجعة بعيدة';
    if (this.sessionType === 'near-review') return 'مهمة مراجعة قريبة';
    return 'جلسة حفظ جديد';
  }

  get accuracyPercentage(): number {
    if (this.effectiveRecitationResult?.accuracyPercentage !== undefined && this.effectiveRecitationResult?.accuracyPercentage !== null) {
      return Math.round(this.effectiveRecitationResult.accuracyPercentage);
    }
    return 100;
  }

  get masteryRating(): { label: string; tagClass: string; desc: string } {
    const acc = this.accuracyPercentage;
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
    return !!this.effectiveRecitationResult && ((this.effectiveRecitationResult.totalWords || 0) > 0 || this.effectiveWords.length > 0);
  }

  get formattedDuration(): string {
    const sec = Math.round(this.effectiveRecitationResult?.durationSeconds || 0);
    if (sec <= 0) return 'مكتملة بنجاح';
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

  get improvementPercentage(): number {
    if (this.beforeMistakes === 0) return 100;
    const rate = Math.round((this.fixedMistakesCount / this.beforeMistakes) * 100);
    return Math.min(100, Math.max(0, rate));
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

  get filteredMutashabihat(): any[] {
    if (!this.mutashabihatPhrases || !this.mutashabihatPhrases.length) return [];
    const q = this.mutashabihatSearch.trim().toLowerCase();
    if (!q) return this.mutashabihatPhrases;
    return this.mutashabihatPhrases.filter(item => {
      const phrase = (item.phrase || item.text || '').toLowerCase();
      const surahs = (item.surahNames || '').toLowerCase();
      return phrase.includes(q) || surahs.includes(q);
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
