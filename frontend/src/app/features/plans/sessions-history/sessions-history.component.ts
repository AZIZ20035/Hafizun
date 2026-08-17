import { Component, OnInit, OnDestroy, inject, signal, computed, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ActivePlanService } from '@core/services/active-plan.service';
import { PlanService } from '../services/plan.service';
import { SessionHistoryDto, GetPlanDetailsResponse, PlanItemStatus, ReviewType } from '../models/plan.models';

export type SessionTypeFilter = 'all' | 'memorization' | 'review';
export type SessionSortBy = 'newest' | 'oldest' | 'accuracy' | 'duration';
export type ViewMode = 'grid' | 'timeline';

@Component({
  selector: 'app-sessions-history',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  templateUrl: './sessions-history.component.html',
  styleUrl: './sessions-history.component.css'
})
export class SessionsHistoryComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly activePlanService = inject(ActivePlanService);
  private readonly planService = inject(PlanService);

  planId = signal<string | null>(null);
  planName = signal<string | null>(null);
  planDetails = signal<GetPlanDetailsResponse | null>(null);

  // Pagination & List state
  sessions = signal<SessionHistoryDto[]>([]);
  page = signal(1);
  pageSize = signal(15);
  totalPages = signal(0);
  totalCount = signal(0);

  isLoading = signal(false);
  isLoadingMore = signal(false);
  error = signal<string | null>(null);

  // Controls & Filters
  selectedTypeFilter = signal<SessionTypeFilter>('all');
  searchQuery = signal<string>('');
  sortBy = signal<SessionSortBy>('newest');
  viewMode = signal<ViewMode>('grid');

  private routeSub?: Subscription;
  private observer?: IntersectionObserver;
  private scrollTrigger?: ElementRef;

  // Setter ViewChild to safely handle element instantiation in DOM
  @ViewChild('scrollTrigger', { static: false }) set scrollTriggerRef(ref: ElementRef | undefined) {
    if (ref) {
      this.scrollTrigger = ref;
      this.setupIntersectionObserver();
    }
  }

  // Computed Properties for Analytics & Filtering
  filteredSessions = computed(() => {
    let list = [...this.sessions()];

    // Filter by Session Type
    const type = this.selectedTypeFilter();
    if (type !== 'all') {
      list = list.filter(s => (s.type || '').toLowerCase() === type.toLowerCase());
    }

    // Search by Surah Name / Ayahs
    const query = this.searchQuery().trim().toLowerCase();
    if (query) {
      list = list.filter(s => (s.surahAyahs || '').toLowerCase().includes(query));
    }

    // Sort List
    const sort = this.sortBy();
    list.sort((a, b) => {
      if (sort === 'newest') {
        return new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime();
      }
      if (sort === 'oldest') {
        return new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime();
      }
      if (sort === 'accuracy') {
        return (b.accuracyPercentage || 0) - (a.accuracyPercentage || 0);
      }
      if (sort === 'duration') {
        return (b.durationSeconds || 0) - (a.durationSeconds || 0);
      }
      return 0;
    });

    return list;
  });

  averageAccuracy = computed(() => {
    const list = this.sessions();
    if (list.length === 0) return 0;
    const totalAcc = list.reduce((acc, curr) => acc + (curr.accuracyPercentage || 0), 0);
    return Math.round((totalAcc / list.length) * 10) / 10;
  });

  totalDurationSeconds = computed(() => {
    return this.sessions().reduce((acc, curr) => acc + (curr.durationSeconds || 0), 0);
  });

  bestAccuracy = computed(() => {
    const list = this.sessions();
    if (list.length === 0) return 0;
    return Math.max(...list.map(s => s.accuracyPercentage || 0));
  });

  memorizationCount = computed(() => {
    return this.sessions().filter(s => (s.type || '').toLowerCase() === 'memorization').length;
  });

  reviewCount = computed(() => {
    return this.sessions().filter(s => (s.type || '').toLowerCase() === 'review').length;
  });

  ngOnInit(): void {
    this.routeSub = this.route.paramMap.subscribe(params => {
      let id = params.get('planId');
      if (!id) {
        id = this.activePlanService.currentPlanId();
      }
      this.planId.set(id);
      if (id) {
        this.loadPlanInfo(id);
        this.loadInitialSessions(id);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.routeSub) {
      this.routeSub.unsubscribe();
    }
    if (this.observer) {
      this.observer.disconnect();
    }
  }

  loadPlanInfo(planId: string): void {
    this.planService.getPlanById(planId).subscribe({
      next: (res) => {
        const isSuccess = res.isSuccess ?? res.success;
        if (isSuccess && res.data) {
          this.planDetails.set(res.data);
          if (res.data.planName) {
            this.planName.set(res.data.planName);
          }
        }
      },
      error: () => {
        // Non-critical, ignore
      }
    });
  }

  loadInitialSessions(planId: string): void {
    this.isLoading.set(true);
    this.error.set(null);
    this.page.set(1);
    this.sessions.set([]);

    this.planService.getSessionHistory(planId, 1, this.pageSize()).subscribe({
      next: (res) => {
        const isSuccess = res.isSuccess ?? res.success;
        if (isSuccess && res.data) {
          const data = res.data;
          this.sessions.set(data.items || []);
          this.totalPages.set(data.totalPages || 0);
          this.totalCount.set(data.totalCount || 0);
        } else {
          this.error.set(res.message || 'حدث خطأ أثناء جلب سجل الجلسات.');
        }
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('Error fetching sessions:', err);
        this.error.set('تعذر الاتصال بالخادم. يرجى التحقق من الاتصال بالإنترنت.');
        this.isLoading.set(false);
      }
    });
  }

  loadMoreSessions(): void {
    const id = this.planId();
    if (!id || this.isLoadingMore() || this.isLoading()) return;

    const nextPage = this.page() + 1;
    if (nextPage > this.totalPages()) return;

    this.isLoadingMore.set(true);
    this.planService.getSessionHistory(id, nextPage, this.pageSize()).subscribe({
      next: (res) => {
        const isSuccess = res.isSuccess ?? res.success;
        if (isSuccess && res.data) {
          const data = res.data;
          this.sessions.update(prev => [...prev, ...(data.items || [])]);
          this.page.set(nextPage);
          this.totalPages.set(data.totalPages || 0);
          this.totalCount.set(data.totalCount || 0);
        }
        this.isLoadingMore.set(false);
      },
      error: (err) => {
        console.error('Error loading more sessions:', err);
        this.isLoadingMore.set(false);
      }
    });
  }

  retryFetch(): void {
    const id = this.planId();
    if (id) {
      this.loadInitialSessions(id);
    }
  }

  setFilter(type: SessionTypeFilter): void {
    this.selectedTypeFilter.set(type);
  }

  setViewMode(mode: ViewMode): void {
    this.viewMode.set(mode);
  }

  onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.searchQuery.set(input?.value || '');
  }

  onSortChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.sortBy.set(select.value as SessionSortBy);
  }

  clearFilters(): void {
    this.searchQuery.set('');
    this.selectedTypeFilter.set('all');
    this.sortBy.set('newest');
  }

  openSessionReport(session: SessionHistoryDto): void {
    const pId = this.planId();
    if (!pId || !session) return;

    const navigateToTask = (plan: GetPlanDetailsResponse | null) => {
      const raw = session as any;
      let targetTaskId: string | null = raw.taskId || raw.TaskId || raw.planTaskId || raw.PlanTaskId || null;
      let resolvedType: string = (raw.type || raw.Type || '').toLowerCase();
      let queryTaskType: string = 'NewMemorization';

      if (plan) {
        const memSessions = plan.memorizationSessions || [];
        const revTasks = plan.reviewTasks || [];

        const isReview = resolvedType.includes('review') || resolvedType.includes('مراجعة');

        if (isReview) {
          // 1. Match by exact recitationResult ID or taskId
          let matchedRev = revTasks.find(
            t => t.taskId === raw.id || 
                 t.recitationResult?.id === raw.id ||
                 (t as any).recitationResultId === raw.id
          );

          // 2. Match by surah names in surahAyahs (e.g. "الفاتحة", "البقرة")
          if (!matchedRev && raw.surahAyahs) {
            matchedRev = revTasks.find(t => {
              if (t.pages && Array.isArray(t.pages)) {
                return t.pages.some((p: any) => {
                  const sName = p.surahName || p.nameArabic;
                  return sName && raw.surahAyahs.includes(sName);
                });
              }
              return false;
            });
          }

          // 3. Match by completedAt timestamp
          if (!matchedRev && raw.completedAt) {
            const rawTime = new Date(raw.completedAt).getTime();
            matchedRev = revTasks.find(t => 
              t.completedAt && Math.abs(new Date(t.completedAt).getTime() - rawTime) < 86400000
            );
          }

          // 4. Fallback to first completed review task or first review task
          if (!matchedRev) {
            matchedRev = revTasks.find(t => t.status === PlanItemStatus.Completed || !!t.completedAt || !!t.recitationResult) || revTasks[0];
          }

          if (matchedRev) {
            targetTaskId = matchedRev.taskId;
            queryTaskType = matchedRev.reviewType === ReviewType.FarReview ? 'FarReview' : 'NearReview';
          } else {
            queryTaskType = 'NearReview';
          }
          resolvedType = 'review';
        } else {
          // Memorization session matching
          let matchedMem = memSessions.find(
            s => s.sessionId === raw.id || 
                 s.recitationResult?.id === raw.id ||
                 (s as any).recitationResultId === raw.id
          );

          if (!matchedMem && raw.completedAt) {
            const rawTime = new Date(raw.completedAt).getTime();
            matchedMem = memSessions.find(s => 
              s.completedAt && Math.abs(new Date(s.completedAt).getTime() - rawTime) < 86400000
            );
          }

          if (!matchedMem) {
            matchedMem = memSessions.find(s => s.status === PlanItemStatus.Completed || !!s.completedAt || !!s.recitationResult) || memSessions[0];
          }

          if (matchedMem) {
            targetTaskId = matchedMem.sessionId;
          }
          queryTaskType = 'NewMemorization';
          resolvedType = 'memorization';
        }
      }

      const finalTaskId = targetTaskId || raw.taskId || raw.sessionId || raw.id || raw.Id;
      if (!finalTaskId) return;

      if (resolvedType.includes('review') || resolvedType === 'مراجعة') {
        this.router.navigate(['/app/plans', pId, 'review-tasks', finalTaskId], {
          queryParams: { taskType: queryTaskType, recitationResultId: raw.id }
        });
      } else {
        this.router.navigate(['/app/plans', pId, 'sessions', finalTaskId], {
          queryParams: { taskType: queryTaskType, recitationResultId: raw.id }
        });
      }
    };

    const currentPlan = this.planDetails();
    if (currentPlan && (currentPlan.memorizationSessions?.length || currentPlan.reviewTasks?.length)) {
      navigateToTask(currentPlan);
    } else {
      this.isLoading.set(true);
      this.planService.getPlanById(pId).subscribe({
        next: (res) => {
          this.isLoading.set(false);
          const planData = (res.isSuccess ?? res.success) ? res.data : null;
          if (planData) {
            this.planDetails.set(planData);
          }
          navigateToTask(planData);
        },
        error: () => {
          this.isLoading.set(false);
          navigateToTask(null);
        }
      });
    }
  }

  private setupIntersectionObserver(): void {
    if (this.observer) {
      this.observer.disconnect();
    }

    this.observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        const hasMore = this.page() < this.totalPages();
        if (hasMore && !this.isLoading() && !this.isLoadingMore()) {
          this.loadMoreSessions();
        }
      }
    }, {
      root: null,
      threshold: 0.1,
      rootMargin: '150px'
    });

    if (this.scrollTrigger) {
      this.observer.observe(this.scrollTrigger.nativeElement);
    }
  }

  // Formatting Helpers

  toArabicDigits(val: number | string): string {
    return String(val).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }

  formatDuration(seconds: number): string {
    const totalSec = Math.round(seconds || 0);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;

    const hAr = this.toArabicDigits(h);
    const mAr = this.toArabicDigits(m);
    const sAr = this.toArabicDigits(s);

    if (h > 0) {
      return `${hAr} س و ${mAr} د`;
    }
    if (m > 0) {
      return `${mAr} د و ${sAr} ث`;
    }
    return `${sAr} ث`;
  }

  formatDate(dateStr: string | Date): string {
    if (!dateStr) return '';
    try {
      const date = new Date(dateStr);
      const options: Intl.DateTimeFormatOptions = {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      };
      return new Intl.DateTimeFormat('ar-EG', options).format(date);
    } catch (e) {
      return String(dateStr);
    }
  }

  translateSessionType(type: string): string {
    if (!type) return 'غير محدد';
    const lower = type.toLowerCase();
    if (lower === 'memorization') return 'تلاوة وحفظ';
    if (lower === 'review') return 'مراجعة وتثبيت';
    return type;
  }
}

