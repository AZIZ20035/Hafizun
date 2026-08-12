import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PlanService } from '../services/plan.service';
import { QuranMetadataService } from '../services/quran-metadata.service';
import { GetPlanDetailsResponse, PlanItemStatus, PlanStatus, PLAN_STATUS_LABELS, PlanReviewTask, ReviewType } from '../models/plan.models';
import { SurahMetadata } from '../models/plan-wizard.models';
import { formatArabicWeeks } from '../utils/plan-estimate.util';

export interface MappedSession {
  sessionId: string;
  orderIndex: number;
  pages: number[];
  status: PlanItemStatus;
  statusLabel: 'completed' | 'active' | 'locked';
  dayName: string;
  dateLabel: string;
  prevDayName?: string;
}

export interface MappedReviewTask {
  taskId: string;
  orderIndex: number;
  sequenceNumber: number;
  pages: number[];
  startPage: number;
  endPage: number;
  status: PlanItemStatus;
  statusLabel: 'completed' | 'active' | 'locked';
  surahNames: string;
  pageRangeText: string;
  
  // Temp fields for Phase 2 (Items 3 & 4)
  tempLevelClass: string;
  tempLevelLabel: string;
  tempStatusLabel: string;
  tempDurationLabel: string;
}

@Component({
  selector: 'app-plan-details',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './plan-details.component.html',
  styleUrls: ['./plan-details.component.css']
})
export class PlanDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly planService = inject(PlanService);
  private readonly quranMetadataService = inject(QuranMetadataService);

  planId: string | null = null;
  plan: GetPlanDetailsResponse | null = null;
  mappedSessions: MappedSession[] = [];
  nearReviewTasks: MappedReviewTask[] = [];
  farReviewTasks: MappedReviewTask[] = [];
  private surahsMetadata: SurahMetadata[] = [];
  
  isLoading = true;
  error: string | null = null;

  // Delete Plan modal state
  isDeleteModalOpen = false;
  isDeleting = false;
  deleteError: string | null = null;


  // Temporary mockup data for fields not yet ready in the backend
  // keeping them centrally located as requested in Phase 1
  readonly tempFields = {
    masteryPercentage: 96,
    masteryLabel: 'ممتاز',
    todayRecitationMinutes: 25,
    averageErrorsPerSession: 1.2,
    averageErrorsLabel: 'تحسن مستمر',
    timelineItemMastery: 98
  };

  // Temporary data for Phase 2 (Items 1, 2, 3, 4)
  readonly phase2TempData = {
    nearReview: {
      streakDays: 14,
      streakText: 'مستمر ١٤ يوماً'
    },
    farReview: {
      streakDays: 7,
      streakText: 'مستمر ٧ أيام'
    },
    taskDetails: [
      { levelLabel: 'مستوى ضعيف', levelClass: 'level-weak', statusLabel: 'التالي في الطابور', durationLabel: '٥ د' },
      { levelLabel: 'مستوى متوسط', levelClass: 'level-medium', statusLabel: 'مستحقة غداً', durationLabel: '٦ د' },
      { levelLabel: 'قوي جداً', levelClass: 'level-strong', statusLabel: 'التالي في الطابور', durationLabel: '١٠ د' },
      { levelLabel: 'قوي جداً', levelClass: 'level-strong', statusLabel: 'مستحقة لاحقاً', durationLabel: '٨ د' }
    ]
  };

  ngOnInit(): void {
    this.planId = this.route.snapshot.paramMap.get('planId');
    if (this.planId) {
      this.loadPlanDetails(this.planId);
    } else {
      this.error = 'معرّف الخطة غير صالح.';
      this.isLoading = false;
    }
  }

  loadPlanDetails(id: string): void {
    this.isLoading = true;
    this.error = null;
    
    forkJoin({
      plan: this.planService.getPlanById(id),
      metadata: this.quranMetadataService.getQuranMetadata().pipe(
        catchError(err => {
          console.error('Failed to load Quran metadata:', err);
          return of({ surahs: [], juzs: [] });
        })
      )
    }).subscribe({
      next: (result) => {
        const planResponse = result.plan;
        const isSuccess = planResponse.isSuccess ?? planResponse.success;
        if (isSuccess && planResponse.data) {
          this.plan = planResponse.data;
          this.surahsMetadata = result.metadata?.surahs || [];
          
          this.mapSessions(planResponse.data);
          
          // Map and group review tasks
          const rawReviewTasks = planResponse.data.reviewTasks || [];
          const mappedTasks = this.mapReviewTasks(rawReviewTasks, this.surahsMetadata);
          this.groupReviewTasks(mappedTasks, rawReviewTasks);
        } else {
          this.error = planResponse.message || 'تعذر تحميل تفاصيل الخطة.';
        }
        this.isLoading = false;
      },
      error: (err) => {
        console.error('Error fetching plan details:', err);
        this.error = 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت وإعادة المحاولة.';
        this.isLoading = false;
      }
    });
  }

  private mapReviewTasks(rawTasks: PlanReviewTask[], surahs: SurahMetadata[]): MappedReviewTask[] {
    return (rawTasks || []).map((t, index) => {
      // Extract flat list of page numbers
      const flatPages: number[] = [];
      if (t.pages && t.pages.length > 0) {
        t.pages.forEach(p => {
          if (typeof p === 'number') {
            flatPages.push(p);
          } else if (p && p.pageNumbers) {
            flatPages.push(...p.pageNumbers);
          }
        });
      }

      let startPage = 0;
      let endPage = 0;
      if (flatPages.length > 0) {
        startPage = Math.min(...flatPages);
        endPage = Math.max(...flatPages);
      }

      let surahNames = '';
      if (t.pages && t.pages.length > 0) {
        surahNames = t.pages
          .map(p => typeof p === 'number' ? '' : p.surahName)
          .filter(name => !!name)
          .join(' • ');
      }

      if (!surahNames) {
        // Fallback to local surahs metadata check
        if (surahs && surahs.length > 0 && startPage > 0 && endPage > 0) {
          const overlapping = surahs.filter(s => s.startPage <= endPage && s.endPage >= startPage);
          if (overlapping.length > 0) {
            surahNames = overlapping.map(s => s.nameArabic || s.name).join(' • ');
          }
        }
      }

      if (!surahNames) {
        surahNames = startPage > 0 ? `الصفحات ${this.toArabicDigits(startPage)} - ${this.toArabicDigits(endPage)}` : 'ورد غير محدد';
      } else {
        if (!surahNames.startsWith('سورة') && !surahNames.startsWith('جزء')) {
          surahNames = `سورة ${surahNames}`;
        }
      }

      let pageRangeText = '';
      if (startPage > 0) {
        if (startPage === endPage) {
          pageRangeText = `الورد صفحة ${this.toArabicDigits(startPage)}`;
        } else {
          pageRangeText = `الورد من الصفحة ${this.toArabicDigits(startPage)} إلى الصفحة ${this.toArabicDigits(endPage)}`;
        }
      } else {
        pageRangeText = 'ورد بدون صفحات محددة';
      }

      let statusLabel: 'completed' | 'active' | 'locked' = 'locked';
      if (t.status === PlanItemStatus.Completed || (t.status as any) === 'Completed' || (t.status as any) === 2) {
        statusLabel = 'completed';
      } else if (t.status === PlanItemStatus.Available || (t.status as any) === 'Available' || (t.status as any) === 1) {
        statusLabel = 'active';
      }

      const tempTaskIndex = index % this.phase2TempData.taskDetails.length;
      const tempDetail = this.phase2TempData.taskDetails[tempTaskIndex];

      return {
        taskId: t.taskId,
        orderIndex: t.orderIndex,
        sequenceNumber: index + 1,
        pages: flatPages,
        startPage,
        endPage,
        status: t.status,
        statusLabel,
        surahNames,
        pageRangeText,
        tempLevelClass: tempDetail.levelClass,
        tempLevelLabel: tempDetail.levelLabel,
        tempStatusLabel: tempDetail.statusLabel,
        tempDurationLabel: tempDetail.durationLabel
      };
    });
  }

  private groupReviewTasks(mappedTasks: MappedReviewTask[], rawTasks: PlanReviewTask[]): void {
    this.nearReviewTasks = [];
    this.farReviewTasks = [];
    
    mappedTasks.forEach((mt, idx) => {
      const rawTask = rawTasks[idx];
      if (rawTask) {
        const typeVal = rawTask.reviewType;
        const isNear = typeVal === ReviewType.NearReview || 
                       (typeVal as any) === 0 || 
                       String(typeVal || '').toLowerCase().includes('near');
                       
        const isFar = typeVal === ReviewType.FarReview || 
                      (typeVal as any) === 1 || 
                      String(typeVal || '').toLowerCase().includes('far');

        if (isNear) {
          this.nearReviewTasks.push({
            ...mt,
            sequenceNumber: this.nearReviewTasks.length + 1
          });
        } else if (isFar) {
          this.farReviewTasks.push({
            ...mt,
            sequenceNumber: this.farReviewTasks.length + 1
          });
        } else {
          console.warn(`Unrecognized review task type for task ${rawTask.taskId}: ${typeVal}. Defaulting to near review.`);
          this.nearReviewTasks.push({
            ...mt,
            sequenceNumber: this.nearReviewTasks.length + 1
          });
        }
      }
    });
  }

  toArabicDigits(val: number): string {
    return String(val).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }

  retryLoad(): void {
    if (this.planId) {
      this.loadPlanDetails(this.planId);
    }
  }

  // Centralized mapper to construct clean view-model properties for the timeline
  private mapSessions(planData: GetPlanDetailsResponse): void {
    const rawSessions = planData.memorizationSessions || [];
    this.mappedSessions = rawSessions.map((s, index) => {
      const sDate = this.getSessionDate(planData.createdAt, planData.memorizationSessionDays, index);
      const dayName = this.getSessionDayName(sDate);
      const dateLabel = this.getSessionDateLabel(sDate);
      
      let statusLabel: 'completed' | 'active' | 'locked' = 'locked';
      if (s.status === PlanItemStatus.Completed || (s.status as any) === 'Completed' || (s.status as any) === 2) {
        statusLabel = 'completed';
      } else if (s.status === PlanItemStatus.Available || (s.status as any) === 'Available' || (s.status as any) === 1) {
        statusLabel = 'active';
      } else {
        statusLabel = 'locked';
      }
      
      const prevDayName = index > 0 ? this.getSessionDayName(
        this.getSessionDate(planData.createdAt, planData.memorizationSessionDays, index - 1)
      ) : undefined;
      
      return {
        sessionId: s.sessionId,
        orderIndex: s.orderIndex,
        pages: s.pages,
        status: s.status,
        statusLabel,
        dayName,
        dateLabel,
        prevDayName
      };
    });
  }

  // View helpers & derivations
  getStatusLabel(status: any): string {
    if (status === PlanStatus.Active || status === 'Active' || status === 1) return 'نشطة';
    if (status === PlanStatus.Completed || status === 'Completed' || status === 2) return 'مكتملة';
    if (status === PlanStatus.Draft || status === 'Draft' || status === 0) return 'مسودة';
    if (status === PlanStatus.Cancelled || status === 'Cancelled' || status === 3) return 'ملغاة';
    return PLAN_STATUS_LABELS[status as PlanStatus] || 'غير محدد';
  }

  get totalSessions(): number {
    return this.plan?.memorizationSessions?.length || 0;
  }

  get completedSessions(): number {
    if (!this.plan?.memorizationSessions) return 0;
    return this.plan.memorizationSessions.filter(
      s => s.status === PlanItemStatus.Completed || (s.status as any) === 'Completed' || (s.status as any) === 2
    ).length;
  }

  get remainingSessions(): number {
    return Math.max(0, this.totalSessions - this.completedSessions);
  }

  get progressPercentage(): number {
    if (this.totalSessions === 0) return 0;
    return Math.round((this.completedSessions / this.totalSessions) * 100);
  }

  get remainingWeeks(): number {
    if (this.remainingSessions === 0) return 0;
    const sessionDaysCount = this.plan?.memorizationSessionDays?.length || 3; // default to 3 if none specified
    return Math.ceil(this.remainingSessions / sessionDaysCount);
  }

  get remainingWeeksText(): string {
    return formatArabicWeeks(this.remainingWeeks);
  }

  get expectedCompletionDateText(): string {
    if (this.remainingSessions === 0) return 'الخطة مكتملة';
    const completionDate = new Date();
    completionDate.setDate(completionDate.getDate() + this.remainingWeeks * 7);
    return this.getHijriMonthYear(completionDate);
  }

  get memorizedPagesCount(): number {
    if (!this.plan?.memorizationSessions) return 0;
    const completed = this.plan.memorizationSessions.filter(
      s => s.status === PlanItemStatus.Completed || (s.status as any) === 'Completed' || (s.status as any) === 2
    );
    const uniquePages = new Set<number>();
    completed.forEach(s => {
      if (s.pages) {
        s.pages.forEach(p => uniquePages.add(p));
      }
    });
    return uniquePages.size;
  }

  get memorizedPagesText(): string {
    return this.formatArabicPages(this.memorizedPagesCount);
  }

  formatArabicPages(count: number): string {
    const toArabicDigits = (val: number) => String(val).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
    if (count === 0) return 'لا يوجد';
    if (count === 1) return 'صفحة واحدة';
    if (count === 2) return 'صفحتان';
    if (count >= 3 && count <= 10) return `${toArabicDigits(count)} صفحات`;
    return `${toArabicDigits(count)} صفحة`;
  }

  getHijriMonthYear(date: Date): string {
    try {
      const options = {
        calendar: 'islamic-umalqura',
        month: 'long',
        year: 'numeric',
      } as Intl.DateTimeFormatOptions;
      return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', options).format(date);
    } catch {
      return 'شعبان ١٤٤٨ هـ';
    }
  }

  // Circular progress ring calculations
  readonly strokeDasharray = 201; // Circumference for r=32
  
  getStrokeDashoffset(progress: number): number {
    const cleanProgress = Math.min(100, Math.max(0, progress));
    return 201 - (cleanProgress / 100) * 201;
  }

  // Session timeline helper mappings
  private getSessionDate(startDateStr: string, sessionDays: any[], orderIndex: number): Date {
    const start = new Date(startDateStr);
    
    // Extract raw day numbers. The backend returns Day enum values.
    // If they are numbers (0-6) or day name strings, map them:
    const dayMapping: Record<string, number> = {
      'Sunday': 0, 'Monday': 1, 'Tuesday': 2, 'Wednesday': 3,
      'Thursday': 4, 'Friday': 5, 'Saturday': 6
    };
    
    const days = (sessionDays || []).map(d => {
      if (typeof d === 'number') return d;
      if (typeof d === 'string') return dayMapping[d] ?? 0;
      return 0;
    });

    if (days.length === 0) {
      const date = new Date(start);
      date.setDate(start.getDate() + orderIndex * 2);
      return date;
    }

    const sortedDays = [...days].sort((a, b) => a - b);
    let currentDate = new Date(start);
    let count = 0;
    
    // Find matching days of week sequentially matching the order index
    for (let loopLimit = 0; loopLimit < 1000; loopLimit++) {
      const dayOfWeek = currentDate.getDay();
      if (sortedDays.includes(dayOfWeek)) {
        if (count === orderIndex) {
          return currentDate;
        }
        count++;
      }
      currentDate.setDate(currentDate.getDate() + 1);
    }
    
    const fallbackDate = new Date(start);
    fallbackDate.setDate(start.getDate() + orderIndex * 2);
    return fallbackDate;
  }

  private getSessionDayName(sessionDate: Date): string {
    return new Intl.DateTimeFormat('ar-SA', { weekday: 'long' }).format(sessionDate);
  }

  private getSessionDateLabel(sessionDate: Date): string {
    const formatted = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long'
    }).format(sessionDate);
    return `جلسة ${formatted}`;
  }

  // Scroll horizontal timeline using vertical wheel smoothly
  onTimelineWheel(event: WheelEvent, container: HTMLDivElement): void {
    if (event.deltaY !== 0) {
      event.preventDefault();
      container.scrollBy({
        left: -event.deltaY * 1.8,
        behavior: 'smooth'
      });
    }
  }

  // Delete Plan action handlers
  openDeleteModal(): void {
    if (!this.plan || this.isDeleting) return;
    this.deleteError = null;
    this.isDeleteModalOpen = true;
  }

  closeDeleteModal(): void {
    if (this.isDeleting) return;
    this.isDeleteModalOpen = false;
    this.deleteError = null;
  }

  confirmDeletePlan(): void {
    if (!this.planId || this.isDeleting) return;
    this.isDeleting = true;
    this.deleteError = null;

    this.planService.deletePlan(this.planId).subscribe({
      next: (res) => {
        const isSuccess = res.isSuccess ?? res.success;
        if (isSuccess) {
          this.isDeleteModalOpen = false;
          this.isDeleting = false;
          this.router.navigate(['/app/plans']);
        } else {
          this.isDeleting = false;
          this.deleteError = res.message || 'تعذر حذف الخطة. يرجى المحاولة مرة أخرى.';
        }
      },
      error: (err) => {
        console.error('Failed to delete plan:', err);
        this.isDeleting = false;
        this.deleteError = err?.error?.message || 'حدث خطأ أثناء الاتصال بالخادم عند محاولة حذف الخطة.';
      }
    });
  }

  onModalKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.closeDeleteModal();
    }
  }

  viewSessionDetails(sessionId: string): void {
    if (!this.planId || !sessionId) return;
    this.router.navigate(['/app/plans', this.planId, 'sessions', sessionId]);
  }

  viewReviewTaskDetails(taskId: string): void {
    if (!this.planId || !taskId) return;
    this.router.navigate(['/app/plans', this.planId, 'review-tasks', taskId]);
  }

  // Session click / start handler
  startSession(sessionId: string): void {
    if (this.planId && sessionId && sessionId !== 'today') {
      this.viewSessionDetails(sessionId);
    } else if (sessionId === 'today') {
      const activeSession = this.mappedSessions.find(s => s.statusLabel === 'active') || this.mappedSessions[0];
      if (activeSession && this.planId) {
        this.viewSessionDetails(activeSession.sessionId);
      }
    }
  }
}

