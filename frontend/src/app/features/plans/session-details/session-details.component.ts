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
  PlanMemorizationSession,
  PlanItemStatus,
} from '../models/plan.models';
import { SurahMetadata } from '../models/plan-wizard.models';
import {
  GetPageMutashabihatResponse,
  PageMutashabihatState,
  AyahMutashabihat,
} from '../models/mutashabihat.models';

@Component({
  selector: 'app-session-details',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './session-details.component.html',
  styleUrls: ['./session-details.component.css'],
})
export class SessionDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly planService = inject(PlanService);
  private readonly quranMetadataService = inject(QuranMetadataService);
  private readonly mutashabihatService = inject(MutashabihatService);

  planId: string | null = null;
  sessionId: string | null = null;

  plan: GetPlanDetailsResponse | null = null;
  session: PlanMemorizationSession | null = null;
  surahsMetadata: SurahMetadata[] = [];

  pagesState: PageMutashabihatState[] = [];

  isLoading = true;
  error: string | null = null;
  sessionNotFound = false;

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

  // ─── Lifecycle ──────────────────────────────────────────────────────────────

  ngOnInit(): void {
    this.planId = this.route.snapshot.paramMap.get('planId');
    this.sessionId = this.route.snapshot.paramMap.get('sessionId');

    if (this.planId && this.sessionId) {
      this.loadSessionData(this.planId, this.sessionId);
    } else {
      this.error = 'معرّف الخطة أو الجلسة غير صالح.';
      this.isLoading = false;
    }
  }

  // ─── Data Loading ────────────────────────────────────────────────────────────

  loadSessionData(planId: string, sessionId: string): void {
    this.isLoading = true;
    this.error = null;
    this.sessionNotFound = false;

    forkJoin({
      planRes: this.planService.getPlanById(planId),
      metadata: this.quranMetadataService.getQuranMetadata().pipe(
        catchError((err) => {
          console.error('Failed to load Quran metadata:', err);
          return of({ surahs: [], juzs: [] });
        })
      ),
    }).subscribe({
      next: ({ planRes, metadata }) => {
        const isSuccess = planRes.isSuccess ?? planRes.success;
        if (isSuccess && planRes.data) {
          this.plan = planRes.data;
          this.surahsMetadata = metadata?.surahs || [];

          const found = (planRes.data.memorizationSessions || []).find(
            (s) => s.sessionId === sessionId
          );

          if (found) {
            this.session = found;
            this.initPagesState(found.pages || []);
          } else {
            this.sessionNotFound = true;
            this.error = 'لم يتم العثور على جلسة الحفظ المحددة في هذه الخطة.';
          }
        } else {
          this.error = planRes.message || 'تعذر تحميل تفاصيل الخطة.';
        }
        this.isLoading = false;
      },
      error: (err) => {
        console.error('Error loading session details:', err);
        this.error = 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت وإعادة المحاولة.';
        this.isLoading = false;
      },
    });
  }

  private initPagesState(pages: number[]): void {
    this.pagesState = pages.map((pageNum, index) => {
      const cached = this.mutashabihatService.getCachedPage(pageNum);
      const surahNames = this.getSurahNamesForPage(pageNum);

      if (cached) {
        const hasPhrases = (cached.ayahs || []).some(
          (a) => a.phrases && a.phrases.length > 0
        );
        return {
          pageNumber: pageNum,
          state: hasPhrases ? 'loaded' : 'empty',
          data: cached,
          error: null,
          surahNames,
          isExpanded: index === 0,
        } as PageMutashabihatState;
      }

      return {
        pageNumber: pageNum,
        state: 'idle',
        data: null,
        error: null,
        surahNames,
        isExpanded: index === 0,
      } as PageMutashabihatState;
    });

    if (this.pagesState.length > 0 && this.pagesState[0].state === 'idle') {
      this.loadPageMutashabihat(this.pagesState[0].pageNumber);
    }
  }

  // ─── Page Accordion ───────────────────────────────────────────────────────────

  togglePage(pageNumber: number): void {
    const pageItem = this.pagesState.find((p) => p.pageNumber === pageNumber);
    if (!pageItem) return;

    pageItem.isExpanded = !pageItem.isExpanded;

    if (pageItem.isExpanded && (pageItem.state === 'idle' || pageItem.state === 'error')) {
      this.loadPageMutashabihat(pageNumber);
    }
  }

  loadPageMutashabihat(pageNumber: number): void {
    const pageItem = this.pagesState.find((p) => p.pageNumber === pageNumber);
    if (!pageItem) return;

    pageItem.state = 'loading';
    pageItem.error = null;

    this.mutashabihatService.getPageMutashabihat(pageNumber).subscribe({
      next: (res) => {
        const isSuccess = res.isSuccess ?? res.success;
        if (isSuccess && res.data) {
          pageItem.data = res.data;
          const totalPhrases = (res.data.ayahs || []).reduce(
            (acc, a) => acc + (a.phrases?.length || 0),
            0
          );
          pageItem.state = totalPhrases > 0 ? 'loaded' : 'empty';

          // Auto-expand all ayahs and phrases when a page loads
          (res.data.ayahs || []).forEach((ayah) => {
            this.expandedAyahs.add(`${ayah.surahNumber}_${ayah.ayahNumber}`);
            (ayah.phrases || []).forEach((phrase) => {
              this.expandedPhrases.add(phrase.phraseId);
            });
          });
        } else {
          pageItem.state = 'error';
          pageItem.error = res.message || 'تعذر تحميل متشابهات الصفحة.';
        }
      },
      error: (err) => {
        console.error(`Failed to fetch mutashabihat for page ${pageNumber}:`, err);
        pageItem.state = 'error';
        pageItem.error = 'تعذر الاتصال بالخادم لتحميل متشابهات الصفحة.';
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
    if (this.planId && this.sessionId) {
      this.loadSessionData(this.planId, this.sessionId);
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

  get sessionSurahsText(): string {
    if (!this.session || !this.session.pages || this.session.pages.length === 0) {
      return 'غير محدد';
    }

    const minPage = Math.min(...this.session.pages);
    const maxPage = Math.max(...this.session.pages);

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

  get sessionOrderArabic(): string {
    if (!this.session) return '١';
    return this.toArabicDigits(this.session.orderIndex + 1);
  }

  get sessionStatusLabel(): string {
    if (!this.session) return 'غير محدد';
    const s = this.session.status;
    if (s === PlanItemStatus.Completed || (s as any) === 'Completed' || (s as any) === 2) {
      return 'مكتملة';
    }
    if (s === PlanItemStatus.Available || (s as any) === 'Available' || (s as any) === 1) {
      return 'مستحقة للبدء';
    }
    return 'مغلقة';
  }

  get sessionStatusClass(): string {
    if (!this.session) return 'status-locked';
    const s = this.session.status;
    if (s === PlanItemStatus.Completed || (s as any) === 'Completed' || (s as any) === 2) {
      return 'status-completed';
    }
    if (s === PlanItemStatus.Available || (s as any) === 'Available' || (s as any) === 1) {
      return 'status-active';
    }
    return 'status-locked';
  }

  get pageRangeText(): string {
    if (!this.session || !this.session.pages || this.session.pages.length === 0) {
      return 'لا توجد صفحات';
    }
    const minPage = Math.min(...this.session.pages);
    const maxPage = Math.max(...this.session.pages);
    if (minPage === maxPage) {
      return `صفحة ${this.toArabicDigits(minPage)}`;
    }
    return `من صفحة ${this.toArabicDigits(minPage)} إلى ${this.toArabicDigits(maxPage)}`;
  }

  get pagesCountFormatted(): string {
    const count = this.session?.pages?.length || 0;
    if (count === 0) return 'لا يوجد';
    if (count === 1) return 'صفحة واحدة';
    if (count === 2) return 'صفحتان';
    if (count >= 3 && count <= 10) return `${this.toArabicDigits(count)} صفحات`;
    return `${this.toArabicDigits(count)} صفحة`;
  }

  get completedDateFormatted(): string | null {
    if (!this.session?.completedAt) return null;
    try {
      const d = new Date(this.session.completedAt);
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
}
