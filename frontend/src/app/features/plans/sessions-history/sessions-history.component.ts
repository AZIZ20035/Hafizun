import { Component, OnInit, OnDestroy, inject, signal, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ActivePlanService } from '@core/services/active-plan.service';
import { PlanService } from '../services/plan.service';
import { SessionHistoryDto } from '../models/plan.models';

@Component({
  selector: 'app-sessions-history',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './sessions-history.component.html',
  styleUrl: './sessions-history.component.css'
})
export class SessionsHistoryComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly activePlanService = inject(ActivePlanService);
  private readonly planService = inject(PlanService);

  planId = signal<string | null>(null);

  // Pagination & List state
  sessions = signal<SessionHistoryDto[]>([]);
  page = signal(1);
  pageSize = signal(10);
  totalPages = signal(0);
  totalCount = signal(0);

  isLoading = signal(false);
  isLoadingMore = signal(false);
  error = signal<string | null>(null);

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

  ngOnInit(): void {
    this.routeSub = this.route.paramMap.subscribe(params => {
      let id = params.get('planId');
      if (!id) {
        id = this.activePlanService.currentPlanId();
      }
      this.planId.set(id);
      if (id) {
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
      rootMargin: '150px' // pre-trigger before reaching the actual bottom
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
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;

    const mAr = this.toArabicDigits(m);
    const sAr = this.toArabicDigits(s);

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
