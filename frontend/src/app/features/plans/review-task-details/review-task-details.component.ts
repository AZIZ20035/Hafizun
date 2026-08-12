import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PlanService } from '../services/plan.service';
import { QuranMetadataService } from '../services/quran-metadata.service';
import { MutashabihatService } from '../services/mutashabihat.service';
import {
  GetPlanDetailsResponse,
  PlanReviewTask,
  PlanItemStatus,
  ReviewType,
  ReviewTaskAyahErrors,
  ReviewTaskPageErrors,
  GetReviewTaskMistakesResponse,
} from '../models/plan.models';
import { SurahMetadata } from '../models/plan-wizard.models';
import {
  GetPageMutashabihatResponse,
  AyahMutashabihat,
} from '../models/mutashabihat.models';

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

@Component({
  selector: 'app-review-task-details',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './review-task-details.component.html',
  styleUrls: ['./review-task-details.component.css'],
})
export class ReviewTaskDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly planService = inject(PlanService);
  private readonly quranMetadataService = inject(QuranMetadataService);
  private readonly mutashabihatService = inject(MutashabihatService);

  planId: string | null = null;
  taskId: string | null = null;

  plan: GetPlanDetailsResponse | null = null;
  task: PlanReviewTask | null = null;
  surahsMetadata: SurahMetadata[] = [];
  totalMistakesCount = 0;

  pagesState: ReviewTaskPageState[] = [];

  isLoading = true;
  error: string | null = null;
  taskNotFound = false;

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
            this.totalMistakesCount = mistakesData?.totalMistakes || 0;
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

  private initPagesState(pages: number[], mistakesData: GetReviewTaskMistakesResponse | null): void {
    this.pagesState = pages.map((pageNum, index) => {
      const cached = this.mutashabihatService.getCachedPage(pageNum);
      const surahNames = this.getSurahNamesForPage(pageNum);

      // Find mistakes for this page in the response
      const pageMistakes = mistakesData?.pages?.find((p) => p.pageNumber === pageNum);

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
        hasMistakes: pageMistakes?.hasErrors ?? false,
        emptyMistakesMessage: pageMistakes?.emptyMessage || 'لا توجد أخطاء مسجلة في هذه الصفحة.',
        ayahMistakes: pageMistakes?.ayahs || []
      };
    });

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

  get taskTypeLabel(): string {
    if (!this.task) return '';
    return this.task.reviewType === ReviewType.NearReview || (this.task.reviewType as any) === 'NearReview'
      ? 'مراجعة قريبة'
      : 'مراجعة بعيدة';
  }

  get taskStatusLabel(): string {
    if (!this.task) return 'غير محدد';
    const s = this.task.status;
    if (s === PlanItemStatus.Completed || (s as any) === 'Completed' || (s as any) === 2) {
      return 'مكتملة';
    }
    if (s === PlanItemStatus.Available || (s as any) === 'Available' || (s as any) === 1) {
      return 'مستحقة للبدء';
    }
    return 'مغلقة';
  }

  get taskStatusClass(): string {
    if (!this.task) return 'status-locked';
    const s = this.task.status;
    if (s === PlanItemStatus.Completed || (s as any) === 'Completed' || (s as any) === 2) {
      return 'status-completed';
    }
    if (s === PlanItemStatus.Available || (s as any) === 'Available' || (s as any) === 1) {
      return 'status-active';
    }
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
}
