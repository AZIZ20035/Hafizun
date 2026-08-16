import { Component, OnInit, OnDestroy, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PlanService } from '../services/plan.service';
import { QuranMetadataService } from '../services/quran-metadata.service';
import { MutashabihatService } from '../services/mutashabihat.service';
import { RecitationSessionService, SessionConfig } from '../../../core/services/recitation-session.service';
import { RecitationApiError } from '../../../core/services/recitation-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { ThemeService } from '../../../core/services/theme.service';
import {
  GetPlanDetailsResponse,
  PlanReviewTask,
  PlanItemStatus,
  ReviewType,
  MistakeOccurrence,
  ReviewTaskWordError,
  ReviewTaskAyahErrors,
  ReviewTaskPageErrors,
  GetReviewTaskMistakesResponse,
} from '../models/plan.models';
import { SurahMetadata } from '../models/plan-wizard.models';
import {
  GetPageMutashabihatResponse,
  AyahMutashabihat,
  PhraseMutashabihat
} from '../models/mutashabihat.models';

/** A single phrase flattened with its parent ayah context */
export interface FlatPhrase {
  phrase: PhraseMutashabihat;
  surahNameArabic: string;
  surahNumber: number;
  ayahNumber: number;
  ayahTextArabic: string;
  pageNumber: number;
}

export interface OccurrenceModalData {
  surahNameArabic: string;
  ayahNumber: number;
  ayahTextArabic: string;
  phraseTextArabic?: string;
  pageNumber?: number;
}

export interface ReviewTaskPageState {
  pageNumber: number;
  surahNames: string;
  isExpanded: boolean;
  
  // Mutashabihat State
  mutashabihatState: 'idle' | 'loading' | 'loaded' | 'empty' | 'error';
  mutashabihatData: GetPageMutashabihatResponse | null;
  mutashabihatError: string | null;

  // Mistakes State
  hasMistakes: boolean;
  emptyMistakesMessage: string;
  ayahMistakes: ReviewTaskAyahErrors[];
}

export type ReviewViewMode = 'summary' | 'mutashabihat' | 'mic-check';

@Component({
  selector: 'app-review-task-details',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './review-task-details.component.html',
  styleUrls: ['./review-task-details.component.css'],
})
export class ReviewTaskDetailsComponent implements OnInit, OnDestroy {
  readonly themeService = inject(ThemeService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly planService = inject(PlanService);
  private readonly quranMetadataService = inject(QuranMetadataService);
  private readonly mutashabihatService = inject(MutashabihatService);
  private readonly sessionService = inject(RecitationSessionService);
  private readonly toast = inject(ToastService);

  planId: string | null = null;
  taskId: string | null = null;

  plan: GetPlanDetailsResponse | null = null;
  task: PlanReviewTask | null = null;
  surahsMetadata: SurahMetadata[] = [];

  // Mistakes Filtering State
  rawMistakesData: GetReviewTaskMistakesResponse | null = null;
  mistakesFilter: 'all' | 'currentPlan' = 'all';
  totalMistakesAllPlans = 0;
  totalMistakesCurrentPlan = 0;

  get totalMistakesCount(): number {
    return this.mistakesFilter === 'currentPlan'
      ? this.totalMistakesCurrentPlan
      : this.totalMistakesAllPlans;
  }

  pagesState: ReviewTaskPageState[] = [];

  isLoading = true;
  error: string | null = null;
  taskNotFound = false;

  // Wizard Fullscreen State
  isFullscreenMode = false;
  selectedOccurrenceModal: OccurrenceModalData | null = null;
  flatPhrases: FlatPhrase[] = [];
  selectedPhraseIndex = 0;
  showMicCheck = false;

  // View mode (mirroring session-details wizard)
  viewMode: ReviewViewMode = 'summary';

  // Mic Check State
  isStartingSession = false;
  isTestingMic = false;
  micAudioLevel = 0;
  micErrorMessage: string | null = null;
  micPermissionState: 'idle' | 'testing' | 'granted' | 'denied' | 'success' = 'idle';

  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private animFrameId: number | null = null;

  /**
   * Tracks which ayahs are expanded: key = `${surahNumber}_${ayahNumber}`
   * All ayahs start expanded (open by default for readability).
   */
  private expandedAyahs = new Set<string>();

  /**
   * Tracks which phrases are expanded: key = phraseId (number).
   * All phrases start expanded (open by default so similar occurrences are visible).
   */
  private expandedPhrases = new Set<number>();

  ngOnInit(): void {
    this.planId = this.route.snapshot.paramMap.get('planId');
    this.taskId = this.route.snapshot.paramMap.get('taskId');

    if (this.planId && this.taskId) {
      this.loadTaskData(this.planId, this.taskId);
    } else {
      this.error = 'معرّف الخطة أو المهمة غير صالح.';
      this.isLoading = false;
    }
  }

  ngOnDestroy(): void {
    this.stopMicTest();
    this.exitNativeFullscreen();
    if (typeof document !== 'undefined') {
      document.body.classList.remove('session-fullscreen-active');
    }
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.selectedOccurrenceModal) {
        this.closeOccurrenceModal();
      } else if (this.viewMode !== 'summary') {
        this.exitFullscreenMode();
      }
    }
  }

  @HostListener('document:fullscreenchange', ['$event'])
  @HostListener('document:webkitfullscreenchange', ['$event'])
  @HostListener('document:msfullscreenchange', ['$event'])
  onFullscreenChange(): void {
    if (typeof document !== 'undefined') {
      const doc = document as any;
      this.isFullscreenMode = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement);
      if (!this.isFullscreenMode) {
        document.body.classList.remove('session-fullscreen-active');
        if (this.viewMode !== 'summary') {
          this.viewMode = 'summary';
          this.showMicCheck = false;
        }
      }
    }
  }

  // ─── Modal ──────────────────────────────────────────────────────────────────

  openOccurrenceModal(data: OccurrenceModalData): void {
    this.selectedOccurrenceModal = data;
  }

  closeOccurrenceModal(): void {
    this.selectedOccurrenceModal = null;
  }

  loadTaskData(planId: string, taskId: string): void {
    this.isLoading = true;
    this.error = null;
    this.taskNotFound = false;

    forkJoin({
      planRes: this.planService.getPlanById(planId),
      mistakesRes: this.planService.getReviewTaskMistakes(taskId).pipe(
        catchError((err) => {
          console.error('Failed to load review task mistakes:', err);
          return of({ isSuccess: false, data: null, message: 'تعذر تحميل تفاصيل أخطاء المهمة.' });
        })
      ),
      metadata: this.quranMetadataService.getQuranMetadata().pipe(
        catchError((err) => {
          console.error('Failed to load Quran metadata:', err);
          return of({ surahs: [], juzs: [] });
        })
      ),
    }).subscribe({
      next: ({ planRes, mistakesRes, metadata }) => {
        const isSuccess = planRes.isSuccess ?? planRes.success;
        if (isSuccess && planRes.data) {
          this.plan = planRes.data;
          this.surahsMetadata = metadata?.surahs || [];

          const found = (planRes.data.reviewTasks || []).find(
            (t) => t.taskId === taskId
          );

          if (found) {
            const flatPages: number[] = [];
            if (found.pages) {
              found.pages.forEach((p: any) => {
                if (typeof p === 'number') {
                  flatPages.push(p);
                } else if (p && p.pageNumbers) {
                  flatPages.push(...p.pageNumbers);
                }
              });
            }

            this.task = {
              ...found,
              pages: flatPages
            };

            const mistakesData = mistakesRes.isSuccess ? mistakesRes.data : null;
            this.rawMistakesData = mistakesData;
            this.calculateMistakesCounts(mistakesData);
            this.initPagesState(flatPages, mistakesData);
          } else {
            this.taskNotFound = true;
            this.error = 'لم يتم العثور على مهمة المراجعة المحددة في هذه الخطة.';
          }
        } else {
          this.error = planRes.message || 'تعذر تحميل تفاصيل الخطة.';
        }
        this.isLoading = false;
      },
      error: (err) => {
        console.error('Error loading task details:', err);
        this.error = 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت وإعادة المحاولة.';
        this.isLoading = false;
      },
    });
  }

  private calculateMistakesCounts(mistakesData: GetReviewTaskMistakesResponse | null): void {
    let all = 0;
    let cur = 0;
    if (mistakesData?.pages) {
      for (const p of mistakesData.pages) {
        for (const a of p.ayahs || []) {
          for (const w of a.words || []) {
            for (const occ of w.occurrences || []) {
              all++;
              if (occ.isCurrentPlan || (this.planId && occ.planId === this.planId)) {
                cur++;
              }
            }
          }
        }
      }
    }
    this.totalMistakesAllPlans = all;
    this.totalMistakesCurrentPlan = cur;
  }

  setMistakesFilter(filter: 'all' | 'currentPlan'): void {
    if (this.mistakesFilter === filter) return;
    this.mistakesFilter = filter;
    this.applyMistakesFilter();
  }

  private applyMistakesFilter(): void {
    if (!this.pagesState || this.pagesState.length === 0) return;

    for (const pageState of this.pagesState) {
      const pageMistakes = this.rawMistakesData?.pages?.find((p) => p.pageNumber === pageState.pageNumber);
      if (!pageMistakes || !pageMistakes.ayahs || pageMistakes.ayahs.length === 0) {
        pageState.hasMistakes = false;
        pageState.ayahMistakes = [];
        pageState.emptyMistakesMessage = pageMistakes?.emptyMessage || 'لا توجد أخطاء مسجلة في هذه الصفحة.';
        continue;
      }

      if (this.mistakesFilter === 'all') {
        pageState.hasMistakes = pageMistakes.hasErrors && pageMistakes.ayahs.length > 0;
        pageState.ayahMistakes = pageMistakes.ayahs;
        pageState.emptyMistakesMessage = pageMistakes.emptyMessage || 'لا توجد أخطاء مسجلة في هذه الصفحة.';
      } else {
        // Filter occurrences for current plan
        const filteredAyahs: ReviewTaskAyahErrors[] = [];

        for (const ayah of pageMistakes.ayahs) {
          const filteredWords = (ayah.words || [])
            .map((word) => {
              const occurrences = (word.occurrences || []).filter(
                (occ) => occ.isCurrentPlan || (this.planId && occ.planId === this.planId)
              );
              return { ...word, occurrences };
            })
            .filter((word) => word.occurrences.length > 0);

          if (filteredWords.length > 0) {
            filteredAyahs.push({
              ...ayah,
              words: filteredWords,
            });
          }
        }

        pageState.ayahMistakes = filteredAyahs;
        pageState.hasMistakes = filteredAyahs.length > 0;
        pageState.emptyMistakesMessage = pageState.hasMistakes
          ? ''
          : 'لا توجد أخطاء مسجلة لهذه الصفحة في الخطة الحالية.';
      }
    }
  }

  isOccurrenceFromCurrentPlan(occ: MistakeOccurrence): boolean {
    return !!(occ.isCurrentPlan || (this.planId && occ.planId === this.planId));
  }

  private initAndFlatten(pages: number[]): void {
    if (!pages || pages.length === 0) {
      this.flatPhrases = [];
      return;
    }

    const requests = pages.map((pageNum) =>
      this.mutashabihatService.getPageMutashabihat(pageNum).pipe(
        catchError((err) => {
          console.error(`Error loading mutashabihat for page ${pageNum}:`, err);
          return of({ success: false, isSuccess: false, data: null, message: 'Error' });
        })
      )
    );

    forkJoin(requests).subscribe({
      next: (responses) => {
        const allFlat: FlatPhrase[] = [];

        pages.forEach((pageNum, idx) => {
          const res = responses[idx];
          const isSuccess = res?.isSuccess ?? res?.success;
          const data: GetPageMutashabihatResponse | null = isSuccess ? res.data : null;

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

        this.flatPhrases = allFlat;
        this.selectedPhraseIndex = 0;
      },
      error: (err) => {
        console.error('Error fetching mutashabihat pages:', err);
        this.flatPhrases = [];
      },
    });
  }

  private initPagesState(pages: number[], mistakesData: GetReviewTaskMistakesResponse | null): void {
    this.pagesState = pages.map((pageNum, index) => {
      const cached = this.mutashabihatService.getCachedPage(pageNum);
      const surahNames = this.getSurahNamesForPage(pageNum);

      let initialMutashabihatState: 'idle' | 'loading' | 'loaded' | 'empty' | 'error' = 'idle';
      let mutashabihatData = null;
      if (cached) {
        const hasPhrases = (cached.ayahs || []).some(
          (a) => a.phrases && a.phrases.length > 0
        );
        initialMutashabihatState = hasPhrases ? 'loaded' : 'empty';
        mutashabihatData = cached;
      }

      return {
        pageNumber: pageNum,
        surahNames,
        isExpanded: index === 0,
        
        // Mutashabihat State
        mutashabihatState: initialMutashabihatState,
        mutashabihatData,
        mutashabihatError: null,

        // Mistakes State
        hasMistakes: false,
        emptyMistakesMessage: 'لا توجد أخطاء مسجلة في هذه الصفحة.',
        ayahMistakes: []
      };
    });

    this.applyMistakesFilter();

    if (this.pagesState.length > 0 && this.pagesState[0].mutashabihatState === 'idle') {
      this.loadPageMutashabihat(this.pagesState[0].pageNumber);
    }
  }

  // ─── Page Accordion ───────────────────────────────────────────────────────────

  togglePage(pageNumber: number): void {
    const pageItem = this.pagesState.find((p) => p.pageNumber === pageNumber);
    if (!pageItem) return;

    pageItem.isExpanded = !pageItem.isExpanded;

    if (pageItem.isExpanded && (pageItem.mutashabihatState === 'idle' || pageItem.mutashabihatState === 'error')) {
      this.loadPageMutashabihat(pageNumber);
    }
  }

  loadPageMutashabihat(pageNumber: number): void {
    const pageItem = this.pagesState.find((p) => p.pageNumber === pageNumber);
    if (!pageItem) return;

    pageItem.mutashabihatState = 'loading';
    pageItem.mutashabihatError = null;

    this.mutashabihatService.getPageMutashabihat(pageNumber).subscribe({
      next: (res) => {
        const isSuccess = res.isSuccess ?? res.success;
        if (isSuccess && res.data) {
          pageItem.mutashabihatData = res.data;
          const totalPhrases = (res.data.ayahs || []).reduce(
            (acc, a) => acc + (a.phrases?.length || 0),
            0
          );
          pageItem.mutashabihatState = totalPhrases > 0 ? 'loaded' : 'empty';

          // Auto-expand all ayahs and phrases when a page loads
          (res.data.ayahs || []).forEach((ayah) => {
            this.expandedAyahs.add(`${ayah.surahNumber}_${ayah.ayahNumber}`);
            (ayah.phrases || []).forEach((phrase) => {
              this.expandedPhrases.add(phrase.phraseId);
            });
          });
        } else {
          pageItem.mutashabihatState = 'error';
          pageItem.mutashabihatError = res.message || 'تعذر تحميل متشابهات الصفحة.';
        }
      },
      error: (err) => {
        console.error(`Failed to fetch mutashabihat for page ${pageNumber}:`, err);
        pageItem.mutashabihatState = 'error';
        pageItem.mutashabihatError = 'تعذر الاتصال بالخادم لتحميل متشابهات الصفحة.';
      },
    });
  }

  // ─── Ayah Accordion ───────────────────────────────────────────────────────────

  toggleAyah(surahNumber: number, ayahNumber: number): void {
    const key = `${surahNumber}_${ayahNumber}`;
    if (this.expandedAyahs.has(key)) {
      this.expandedAyahs.delete(key);
    } else {
      this.expandedAyahs.add(key);
    }
  }

  isAyahExpanded(surahNumber: number, ayahNumber: number): boolean {
    return this.expandedAyahs.has(`${surahNumber}_${ayahNumber}`);
  }

  // ─── Phrase Accordion ─────────────────────────────────────────────────────────

  togglePhrase(phraseId: number): void {
    if (this.expandedPhrases.has(phraseId)) {
      this.expandedPhrases.delete(phraseId);
    } else {
      this.expandedPhrases.add(phraseId);
    }
  }

  isPhraseExpanded(phraseId: number): boolean {
    return this.expandedPhrases.has(phraseId);
  }

  // ─── Actions ─────────────────────────────────────────────────────────────────

  retryPage(pageNumber: number, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.loadPageMutashabihat(pageNumber);
  }

  retryLoad(): void {
    if (this.planId && this.taskId) {
      this.loadTaskData(this.planId, this.taskId);
    }
  }

  goBack(): void {
    if (this.planId) {
      this.router.navigate(['/app/plans', this.planId]);
    } else {
      this.router.navigate(['/app/plans']);
    }
  }

  // ─── Helper / Computed Values ─────────────────────────────────────────────────

  getSurahNamesForPage(pageNumber: number): string {
    if (!this.surahsMetadata || this.surahsMetadata.length === 0) {
      return `صفحة ${this.toArabicDigits(pageNumber)}`;
    }

    const matching = this.surahsMetadata.filter(
      (s) => s.startPage <= pageNumber && s.endPage >= pageNumber
    );

    if (matching.length === 0) {
      return `صفحة ${this.toArabicDigits(pageNumber)}`;
    }

    return matching.map((s) => s.nameArabic || s.name).join(' • ');
  }

  get taskSurahsText(): string {
    if (!this.task || !this.task.pages || this.task.pages.length === 0) {
      return 'غير محدد';
    }

    const minPage = Math.min(...this.task.pages);
    const maxPage = Math.max(...this.task.pages);

    if (!this.surahsMetadata || this.surahsMetadata.length === 0) {
      return minPage === maxPage
        ? `صفحة ${this.toArabicDigits(minPage)}`
        : `الصفحات ${this.toArabicDigits(minPage)} - ${this.toArabicDigits(maxPage)}`;
    }

    const matching = this.surahsMetadata.filter(
      (s) => s.startPage <= maxPage && s.endPage >= minPage
    );

    if (matching.length === 0) {
      return `الصفحات ${this.toArabicDigits(minPage)} - ${this.toArabicDigits(maxPage)}`;
    }

    return matching.map((s) => s.nameArabic || s.name).join(' • ');
  }

  get isFarReview(): boolean {
    if (!this.task) return false;
    const typeVal = this.task.reviewType;
    return typeVal === ReviewType.FarReview || 
           (typeVal as any) === 1 || 
           (typeVal as any) === '1' ||
           String(typeVal || '').toLowerCase().includes('far');
  }

  get taskTypeLabel(): string {
    if (!this.task) return '';
    return this.isFarReview ? 'مراجعة بعيدة' : 'مراجعة قريبة';
  }

  get resolvedTaskType(): 'FarReview' | 'NearReview' {
    return this.isFarReview ? 'FarReview' : 'NearReview';
  }

  get computedStatus(): 'completed' | 'active' | 'locked' {
    if (!this.task) return 'locked';
    const s = this.task.status;
    const now = new Date();
    const availableDate = this.task.availableAt ? new Date(this.task.availableAt) : null;
    const expireDate = this.task.expireAt ? new Date(this.task.expireAt) : null;

    if (s === PlanItemStatus.Completed || (s as any) === 'Completed' || (s as any) === 2 || !!this.task.completedAt) {
      return 'completed';
    }
    
    if (availableDate || expireDate) {
      let isAvailable = true;
      if (availableDate && now < availableDate) {
        isAvailable = false;
      }
      if (expireDate && now > expireDate) {
        isAvailable = false;
      }
      return isAvailable ? 'active' : 'locked';
    }
    
    if (s === PlanItemStatus.Available || (s as any) === 'Available' || (s as any) === 1) {
      return 'active';
    }
    
    return 'locked';
  }

  get taskStatusLabel(): string {
    const st = this.computedStatus;
    if (st === 'completed') return 'مكتملة';
    if (st === 'active') return 'متاحة الآن';
    return 'مغلقة';
  }

  get taskStatusClass(): string {
    const st = this.computedStatus;
    if (st === 'completed') return 'status-completed';
    if (st === 'active') return 'status-active';
    return 'status-locked';
  }

  get pageRangeText(): string {
    if (!this.task || !this.task.pages || this.task.pages.length === 0) {
      return 'لا توجد صفحات';
    }
    const minPage = Math.min(...this.task.pages);
    const maxPage = Math.max(...this.task.pages);
    if (minPage === maxPage) {
      return `صفحة ${this.toArabicDigits(minPage)}`;
    }
    return `من صفحة ${this.toArabicDigits(minPage)} إلى ${this.toArabicDigits(maxPage)}`;
  }

  get pagesCountFormatted(): string {
    const count = this.task?.pages?.length || 0;
    if (count === 0) return 'لا يوجد';
    if (count === 1) return 'صفحة واحدة';
    if (count === 2) return 'صفحتان';
    if (count >= 3 && count <= 10) return `${this.toArabicDigits(count)} صفحات`;
    return `${this.toArabicDigits(count)} صفحة`;
  }

  get completedDateFormatted(): string | null {
    if (!this.task?.completedAt) return null;
    try {
      const d = new Date(this.task.completedAt);
      return new Intl.DateTimeFormat('ar-SA', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(d);
    } catch {
      return null;
    }
  }

  toArabicDigits(val: number | string): string {
    return String(val).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }

  getAyahsWithPhrases(pageData: GetPageMutashabihatResponse | null): AyahMutashabihat[] {
    if (!pageData || !pageData.ayahs) return [];
    return pageData.ayahs.filter((a) => a.phrases && a.phrases.length > 0);
  }

  getTotalPhrasesCount(pageData: GetPageMutashabihatResponse | null): number {
    if (!pageData || !pageData.ayahs) return 0;
    return pageData.ayahs.reduce((acc, a) => acc + (a.phrases?.length || 0), 0);
  }

  getWordStatusText(status: number): string {
    switch (status) {
      case 2:
        return 'خطأ نطق';
      case 3:
        return 'نسيان';
      case 4:
        return 'زيادة';
      default:
        return 'خطأ غير محدد';
    }
  }

  getWordStatusClass(status: number): string {
    switch (status) {
      case 2:
        return 'badge-wrong';
      case 3:
        return 'badge-missing';
      case 4:
        return 'badge-extra';
      default:
        return 'badge-unknown';
    }
  }

  formatDate(dateStr: string): string {
    try {
      const d = new Date(dateStr);
      return new Intl.DateTimeFormat('ar-SA', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
    } catch {
      return dateStr;
    }
  }

  goToSummaryView(): void {
    this.viewMode = 'summary';
    this.showMicCheck = false;
    this.exitNativeFullscreen();
    if (typeof document !== 'undefined') {
      document.body.classList.remove('session-fullscreen-active');
    }
  }

  goToMutashabihatView(): void {
    this.viewMode = 'mutashabihat';
    this.showMicCheck = false;
    this.enterNativeFullscreen();
  }

  goToMicCheckView(): void {
    this.viewMode = 'mic-check';
    this.showMicCheck = true;
    this.enterNativeFullscreen();
  }

  // ─── Full-screen Management ──────────────────────────────────────────────────

  toggleNativeFullscreen(): void {
    if (typeof document === 'undefined') return;
    const doc = document as any;

    if (!doc.fullscreenElement && !doc.webkitFullscreenElement && !doc.msFullscreenElement) {
      this.enterNativeFullscreen();
    } else {
      this.exitNativeFullscreen();
    }
  }

  enterNativeFullscreen(): void {
    if (typeof document === 'undefined') return;
    const elem = document.documentElement as any;

    if (elem.requestFullscreen) {
      elem.requestFullscreen().catch(() => {});
    } else if (elem.webkitRequestFullscreen) {
      elem.webkitRequestFullscreen().catch(() => {});
    } else if (elem.msRequestFullscreen) {
      elem.msRequestFullscreen().catch(() => {});
    }

    document.body.classList.add('session-fullscreen-active');
    this.isFullscreenMode = true;
  }

  exitNativeFullscreen(): void {
    if (typeof document === 'undefined') return;
    const doc = document as any;

    if (doc.exitFullscreen && doc.fullscreenElement) {
      doc.exitFullscreen().catch(() => {});
    } else if (doc.webkitExitFullscreen && doc.webkitFullscreenElement) {
      doc.webkitExitFullscreen().catch(() => {});
    } else if (doc.msExitFullscreen && doc.msFullscreenElement) {
      doc.msExitFullscreen().catch(() => {});
    }

    document.body.classList.remove('session-fullscreen-active');
    this.isFullscreenMode = false;
  }

  exitFullscreenMode(): void {
    this.goToSummaryView();
    this.exitNativeFullscreen();
  }

  // ─── Mutashabihat Full-screen View Helpers ─────────────────────────────────

  getPhraseSimilarityText(phrase: PhraseMutashabihat): string {
    if (!phrase || !phrase.similarOccurrences || phrase.similarOccurrences.length === 0) {
      return 'لا يوجد تشابه متطابق';
    }
    const count = phrase.similarOccurrences.length;
    if (count === 1) return 'موضع واحد مشابه';
    if (count === 2) return 'موضعان مشابهان';
    if (count >= 3 && count <= 10) return `${this.toArabicDigits(count)} مواضع مشابهة`;
    return `${this.toArabicDigits(count)} موضعاً مشابهاً`;
  }

  get selectedFlat(): FlatPhrase | undefined {
    return this.flatPhrases[this.selectedPhraseIndex];
  }

  getCleanAyahText(text: string): string {
    if (!text) return '';
    return text.replace(/\u06DD\d+/g, '').trim();
  }

  getAyahEndSymbol(ayahNum: number | string): string {
    return ` \u06DD${this.toArabicDigits(Number(ayahNum))}`;
  }

  selectPhrase(index: number): void {
    this.selectedPhraseIndex = index;
    
    // Optional: scroll the list so the selected item is centered
    if (typeof document !== 'undefined') {
      setTimeout(() => {
        const selectedEl = document.getElementById(`phrase-item-${index}`);
        if (selectedEl) {
          selectedEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 50);
    }
  }

  // ─── Availability ─────────────────────────────────────────────────────────

  get canStartReview(): boolean {
    return this.computedStatus === 'active';
  }

  // ─── Microphone Testing (copied from session-details) ─────────────────────

  async toggleMicTest(): Promise<void> {
    if (this.isTestingMic) {
      this.stopMicTest();
      return;
    }
    try {
      this.isTestingMic = true;
      this.micErrorMessage = null;
      this.micPermissionState = 'testing';

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.mediaStream = stream;
      this.micPermissionState = 'granted';

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.audioContext = new AudioCtx();
        const source = this.audioContext.createMediaStreamSource(stream);
        const analyser = this.audioContext.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const updateLevel = () => {
          if (!this.isTestingMic) return;
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          this.micAudioLevel = Math.min(100, Math.round((sum / dataArray.length / 128) * 100));
          this.animFrameId = requestAnimationFrame(updateLevel);
        };
        updateLevel();
      }
      this.micPermissionState = 'success';
    } catch (err: any) {
      this.isTestingMic = false;
      this.micPermissionState = 'denied';
      this.micErrorMessage = 'لم يتم السماح بالوصول للميكروفون. يرجى تفعيل الإذن من إعدادات المتصفح.';
    }
  }

  stopMicTest(): void {
    this.isTestingMic = false;
    this.micAudioLevel = 0;
    if (this.animFrameId) { cancelAnimationFrame(this.animFrameId); this.animFrameId = null; }
    if (this.mediaStream) { this.mediaStream.getTracks().forEach((t) => t.stop()); this.mediaStream = null; }
    if (this.audioContext) { void this.audioContext.close(); this.audioContext = null; }
  }

  // ─── Start Recitation (mirroring session-details, taskType = 'Review') ─────

  async startRecitation(): Promise<void> {
    if (!this.canStartReview || this.isStartingSession) return;
    this.stopMicTest();
    this.isStartingSession = true;

    try {
      const pages = this.task?.pages || [];
      const flatPages: number[] = [];
      pages.forEach((p: any) => {
        if (typeof p === 'number') {
          flatPages.push(p);
        } else if (p && p.pageNumbers) {
          flatPages.push(...p.pageNumbers);
        }
      });

      const uniqueSurahs = Array.from(
        new Set(
          flatPages.flatMap((pg) =>
            this.surahsMetadata
              .filter((s) => s.startPage <= pg && s.endPage >= pg)
              .map((s) => s.nameArabic || s.name)
          )
        )
      );

      const firstPage = flatPages[0] || 1;
      const matchingSurah = this.surahsMetadata.find(
        (s) => s.startPage <= firstPage && s.endPage >= firstPage
      );

      const config: SessionConfig = {
        surahId: matchingSurah?.id || 1,
        startAyah: 1,
        endAyah: 999,
        mode: 'revision',
        showText: false,
        isLiveTask: true,
        taskId: this.taskId || this.task?.taskId || '',
        taskType: this.resolvedTaskType,
        taskSurahNames: uniqueSurahs,
      };

      this.sessionService.activeConfig = config;

      await this.sessionService.startLiveSession(config);
      await this.router.navigate(['/session']);
    } catch (err) {
      console.error('Failed to start live review session:', err);
      const apiErr = RecitationApiError.fromHttp(
        err,
        'تعذر الاتصال بالخادم لبدء التسميع. يرجى التحقق من الاتصال بالإنترنت وإعادة المحاولة.'
      );
      this.micErrorMessage = apiErr.message;
      this.toast.error(apiErr.message, { durationMs: 6000 });
    } finally {
      this.isStartingSession = false;
    }
  }
}
