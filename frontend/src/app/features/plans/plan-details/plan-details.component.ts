import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PlanService } from '../services/plan.service';
import { GetPlanDetailsResponse, PlanItemStatus, PlanStatus, PLAN_STATUS_LABELS } from '../models/plan.models';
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

  planId: string | null = null;
  plan: GetPlanDetailsResponse | null = null;
  mappedSessions: MappedSession[] = [];
  isLoading = true;
  error: string | null = null;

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
    this.planService.getPlanById(id).subscribe({
      next: (response) => {
        const isSuccess = response.isSuccess ?? response.success;
        if (isSuccess && response.data) {
          this.plan = response.data;
          this.mapSessions(response.data);
        } else {
          this.error = response.message || 'تعذر تحميل تفاصيل الخطة.';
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

  // Session click / start handler placeholder
  startSession(sessionId: string): void {
    console.log(`Start session triggered for ID: ${sessionId}. This is a presentational Phase 1 action.`);
  }
}
