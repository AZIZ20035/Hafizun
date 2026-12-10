import { Component, OnInit, OnChanges, SimpleChanges, Input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PlanService } from '../services/plan.service';
import { QuranMetadataService } from '../services/quran-metadata.service';
import { GetPlanDetailsResponse, PlanItemStatus, PlanStatus, PLAN_STATUS_LABELS, PlanReviewTask, ReviewType } from '../models/plan.models';
import { SurahMetadata } from '../models/plan-wizard.models';
import { formatArabicWeeks } from '../utils/plan-estimate.util';
import { checkSessionGating, getAbsenceBalanceInfo, AbsenceBalanceInfo, SessionGatingResult } from '../utils/egypt-date.util';
import { ReflectionReportData } from '../models/reflection-report.models';

export interface MappedSession {
  sessionId: string;
  orderIndex: number;
  pages: number[];
  status: PlanItemStatus;
  statusLabel: 'completed' | 'active' | 'locked' | 'gated';
  dayName: string;
  dateLabel: string;
  prevDayName?: string;
  canStart: boolean;
  gatingReason?: string;
  gatingMessage?: string;
  isRetryWindow?: boolean;
  expireDateLabel?: string;
  availableDateLabel?: string;
  isFirstAttemptWindow?: boolean;
  result?: number;
  accuracyPercentage?: number;
}

export interface DaySlot {
  dayIndex: number; // 0..6 (Sunday..Saturday)
  dayName: string;
  dateLabel: string;
  hasSession: boolean;
  session?: MappedSession;
}

export interface MappedWeek {
  weekNumber: number;
  weekLabel: string;
  days: DaySlot[];
  completedCount: number;
  totalSessionCount: number;
  isCurrentWeek: boolean;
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
}

@Component({
  selector: 'app-plan-details',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './plan-details.component.html',
  styleUrls: ['./plan-details.component.css']
})
export class PlanDetailsComponent implements OnInit, OnChanges {
  @Input() targetPlanId?: string;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly planService = inject(PlanService);
  private readonly quranMetadataService = inject(QuranMetadataService);

  planId: string | null = null;
  plan: GetPlanDetailsResponse | null = null;
  reflectionReport: ReflectionReportData | null = null;
  mappedSessions: MappedSession[] = [];
  mappedWeeks: MappedWeek[] = [];
  selectedWeekIndex = 0;

  nearReviewTasks: MappedReviewTask[] = [];
  farReviewTasks: MappedReviewTask[] = [];
  private surahsMetadata: SurahMetadata[] = [];
  
  isLoading = true;
  error: string | null = null;

  // Delete Plan modal state
  isDeleteModalOpen = false;
  isDeleting = false;
  deleteError: string | null = null;



  ngOnInit(): void {
    this.planId = this.targetPlanId || this.route.snapshot.paramMap.get('planId');
    if (this.planId) {
      this.loadPlanDetails(this.planId);
    } else {
      this.error = 'معرّف الخطة غير صالح.';
      this.isLoading = false;
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['targetPlanId'] && changes['targetPlanId'].currentValue) {
      const newId = changes['targetPlanId'].currentValue;
      if (newId !== this.planId) {
        this.planId = newId;
        this.loadPlanDetails(newId);
      }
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
      ),
      reflection: this.planService.getReflectionReport(id).pipe(
        catchError(err => {
          console.error('Failed to load reflection report:', err);
          return of({ isSuccess: false, data: null, success: false });
        })
      )
    }).subscribe({
      next: (result) => {
        const planResponse = result.plan;
        const isSuccess = planResponse.isSuccess ?? planResponse.success;
        if (isSuccess && planResponse.data) {
          this.plan = planResponse.data;
          this.surahsMetadata = result.metadata?.surahs || [];
          
          this.mapWeeks(planResponse.data);
          
          // Map and group review tasks
          const rawReviewTasks = planResponse.data.reviewTasks || [];
          const mappedTasks = this.mapReviewTasks(rawReviewTasks, this.surahsMetadata);
          this.groupReviewTasks(mappedTasks, rawReviewTasks);

          const reflectionRes = result.reflection as any;
          if ((reflectionRes.isSuccess ?? reflectionRes.success) && reflectionRes.data) {
            this.reflectionReport = reflectionRes.data;
          }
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
      const now = new Date();
      const availableDate = t.availableAt ? new Date(t.availableAt) : null;
      const expireDate = t.expireAt ? new Date(t.expireAt) : null;

      if (t.status === PlanItemStatus.Completed || (t.status as any) === 'Completed' || (t.status as any) === 2 || !!t.completedAt) {
        statusLabel = 'completed';
      } else if (availableDate || expireDate) {
        let isAvailable = true;
        if (availableDate && now < availableDate) {
          isAvailable = false;
        }
        if (expireDate && now > expireDate) {
          isAvailable = false;
        }
        statusLabel = isAvailable ? 'active' : 'locked';
      } else {
        if (t.status === PlanItemStatus.Available || (t.status as any) === 'Available' || (t.status as any) === 1) {
          statusLabel = 'active';
        }
      }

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
        pageRangeText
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

  extractNumericDate(dateLabel?: string): string {
    if (!dateLabel) return '';
    return dateLabel.replace(/^جلسة\s*/, '').trim();
  }

  formatPagesText(pages?: number[]): string {
    if (!pages || pages.length === 0) return 'جلسة حفظ';
    const minPage = Math.min(...pages);
    const maxPage = Math.max(...pages);
    if (minPage === maxPage) {
      return `صفحة ${this.toArabicDigits(minPage)}`;
    }
    return `صفحات ${this.toArabicDigits(minPage)} - ${this.toArabicDigits(maxPage)}`;
  }

  retryLoad(): void {
    if (this.planId) {
      this.loadPlanDetails(this.planId);
    }
  }

  currentWeekIndex = 0;

  selectWeek(index: number): void {
    if (index >= 0 && index < this.mappedWeeks.length) {
      this.selectedWeekIndex = index;
    }
  }

  onWeekSelectChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    if (target && target.value !== undefined) {
      this.selectWeek(Number(target.value));
    }
  }

  prevWeek(): void {
    if (this.selectedWeekIndex > 0) {
      this.selectedWeekIndex--;
    }
  }

  nextWeek(): void {
    if (this.selectedWeekIndex < this.mappedWeeks.length - 1) {
      this.selectedWeekIndex++;
    }
  }

  goToCurrentWeek(): void {
    if (this.currentWeekIndex >= 0 && this.currentWeekIndex < this.mappedWeeks.length) {
      this.selectedWeekIndex = this.currentWeekIndex;
    }
  }

  get visibleWeekTabs(): { week: MappedWeek; index: number }[] {
    if (this.mappedWeeks.length <= 6) {
      return this.mappedWeeks.map((w, idx) => ({ week: w, index: idx }));
    }
    const total = this.mappedWeeks.length;
    const current = this.selectedWeekIndex;
    let start = Math.max(0, current - 2);
    let end = Math.min(total - 1, current + 2);

    if (end - start < 4) {
      if (start === 0) {
        end = Math.min(total - 1, start + 4);
      } else if (end === total - 1) {
        start = Math.max(0, end - 4);
      }
    }

    const result: { week: MappedWeek; index: number }[] = [];
    for (let i = start; i <= end; i++) {
      result.push({ week: this.mappedWeeks[i], index: i });
    }
    return result;
  }

  getShortWeekLabel(weekNum: number): string {
    return `أسبوع ${this.toArabicDigits(weekNum)}`;
  }

  get selectedWeek(): MappedWeek | null {
    return this.mappedWeeks[this.selectedWeekIndex] || null;
  }

  private mapWeeks(planData: GetPlanDetailsResponse): void {
    this.mapSessions(planData);

    // Week starts on Friday (JS index 5)
    // 0: الجمعة (5), 1: السبت (6), 2: الأحد (0), 3: الإثنين (1), 4: الثلاثاء (2), 5: الأربعاء (3), 6: الخميس (4)
    const weekDayIndices = [5, 6, 0, 1, 2, 3, 4];
    const weekDayNames = ['الجمعة', 'السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
    
    const dayMapping: Record<string, number> = {
      'Sunday': 0, 'Monday': 1, 'Tuesday': 2, 'Wednesday': 3,
      'Thursday': 4, 'Friday': 5, 'Saturday': 6,
      'الأحد': 0, 'الإثنين': 1, 'الثلاثاء': 2, 'الأربعاء': 3,
      'الخميس': 4, 'الجمعة': 5, 'السبت': 6
    };

    const sessionDaysRaw = planData.memorizationSessionDays || [];
    const normalizedDays = sessionDaysRaw.map(d => {
      if (typeof d === 'number') return d;
      if (typeof d === 'string') return dayMapping[d] ?? 0;
      return 0;
    });

    const activeDays = normalizedDays.length > 0 ? Array.from(new Set(normalizedDays)).sort((a, b) => a - b) : [0, 1, 3];
    const startDate = new Date(planData.createdAt || Date.now());

    // Calculate Friday of start week
    const dayOfWeek = startDate.getDay();
    const offsetFromFriday = (dayOfWeek + 2) % 7;
    const startFriday = new Date(startDate);
    startFriday.setDate(startDate.getDate() - offsetFromFriday);

    const totalSessions = this.mappedSessions.length;
    const sessionDaysPerWeek = activeDays.length || 3;
    const totalWeeks = Math.max(1, Math.ceil(totalSessions / sessionDaysPerWeek));

    let sessionIndexPointer = 0;
    const weeks: MappedWeek[] = [];
    let currentWeekFoundIndex = 0;

    for (let w = 0; w < totalWeeks; w++) {
      const weekNumber = w + 1;
      const days: DaySlot[] = [];
      let weekCompleted = 0;
      let weekSessionsCount = 0;
      let hasActiveInWeek = false;

      for (let d = 0; d < 7; d++) {
        const jsDayIndex = weekDayIndices[d];
        const dayName = weekDayNames[d];

        const slotDate = new Date(startFriday);
        slotDate.setDate(startFriday.getDate() + (w * 7 + d));
        const dateLabel = this.getSessionDateLabel(slotDate);

        const isConfiguredSessionDay = activeDays.includes(jsDayIndex);
        if (isConfiguredSessionDay && sessionIndexPointer < totalSessions) {
          const sess = this.mappedSessions[sessionIndexPointer];
          sessionIndexPointer++;
          weekSessionsCount++;

          if (sess.statusLabel === 'completed') {
            weekCompleted++;
          }
          if (sess.statusLabel === 'active') {
            hasActiveInWeek = true;
          }

          days.push({
            dayIndex: d,
            dayName,
            dateLabel,
            hasSession: true,
            session: sess
          });
        } else {
          days.push({
            dayIndex: d,
            dayName,
            dateLabel,
            hasSession: false
          });
        }
      }

      if (hasActiveInWeek) {
        currentWeekFoundIndex = w;
      }

      weeks.push({
        weekNumber,
        weekLabel: this.getArabicWeekLabel(weekNumber),
        days,
        completedCount: weekCompleted,
        totalSessionCount: weekSessionsCount,
        isCurrentWeek: hasActiveInWeek
      });
    }

    this.mappedWeeks = weeks;
    const activeIndex = weeks.findIndex(w => w.isCurrentWeek);
    this.currentWeekIndex = activeIndex !== -1 ? activeIndex : 0;
    this.selectedWeekIndex = this.currentWeekIndex;
  }

  getArabicWeekLabel(weekNum: number): string {
    const ordinals: Record<number, string> = {
      1: 'الأول', 2: 'الثاني', 3: 'الثالث', 4: 'الرابع', 5: 'الخامس',
      6: 'السادس', 7: 'السابع', 8: 'الثامن', 9: 'التاسع', 10: 'العاشر'
    };
    const word = ordinals[weekNum] || this.toArabicDigits(weekNum);
    return `الأسبوع ${word}`;
  }

  get isPlanClosed(): boolean {
    const status = this.plan?.status as any;
    const balance = this.plan?.consecutiveAbsenceBalance;
    return status === PlanStatus.Closed || status === 'Closed' || status === 4 || (balance !== undefined && balance <= -3);
  }

  get absenceInfo(): AbsenceBalanceInfo {
    return getAbsenceBalanceInfo(this.plan?.consecutiveAbsenceBalance, this.plan?.status);
  }

  private mapSessions(planData: GetPlanDetailsResponse): void {
    const rawSessions = planData.memorizationSessions || [];
    const isClosed = planData.status === PlanStatus.Closed || 
                     (planData.status as any) === 'Closed' || 
                     (planData.status as any) === 4 || 
                     (planData.consecutiveAbsenceBalance !== undefined && planData.consecutiveAbsenceBalance <= -3);

    this.mappedSessions = rawSessions.map((s, index) => {
      const sDate = this.getSessionDate(planData.createdAt, planData.memorizationSessionDays, index);
      const dayName = this.getSessionDayName(sDate);
      const dateLabel = this.getSessionDateLabel(sDate);
      
      const gating = checkSessionGating(s, planData.status);

      let statusLabel: 'completed' | 'active' | 'locked' | 'gated' = 'locked';
      const isCompleted = s.status === PlanItemStatus.Completed || (s.status as any) === 'Completed' || (s.status as any) === 2 || !!s.completedAt;
      const isAvailable = s.status === PlanItemStatus.Available || (s.status as any) === 'Available' || (s.status as any) === 1;

      if (isCompleted) {
        statusLabel = 'completed';
      } else if (isAvailable) {
        if (isClosed || !gating.canStart) {
          statusLabel = 'gated';
        } else {
          statusLabel = 'active';
        }
      } else {
        statusLabel = 'locked';
      }
      
      const prevDayName = index > 0 ? this.getSessionDayName(
        this.getSessionDate(planData.createdAt, planData.memorizationSessionDays, index - 1)
      ) : undefined;
      
      const accuracy = s.recitationResult?.accuracyPercentage ?? s.accuracyPercentage ?? (s as any).result ?? (s as any).accuracyScore;

      return {
        sessionId: s.sessionId,
        orderIndex: s.orderIndex,
        pages: s.pages,
        status: s.status,
        statusLabel,
        dayName,
        dateLabel,
        prevDayName,
        canStart: gating.canStart,
        gatingReason: gating.reason,
        gatingMessage: gating.message,
        isRetryWindow: gating.isRetryWindow,
        expireDateLabel: gating.expireDateLabel,
        availableDateLabel: gating.availableDateLabel,
        isFirstAttemptWindow: s.isFirstAttemptWindow,
        result: accuracy,
        accuracyPercentage: accuracy
      };
    });
  }

  getSessionMasteryText(session?: MappedSession): string {
    if (!session) return '';
    const acc = session.accuracyPercentage ?? session.result;
    if (acc !== undefined && acc !== null && !isNaN(Number(acc)) && Number(acc) > 0) {
      return `الإتقان: ٪${this.toArabicDigits(Math.round(Number(acc)))}`;
    }
    return 'جلسة مكتملة';
  }

  // View helpers & derivations
  getStatusLabel(status: any): string {
    if (status === PlanStatus.Active || status === 'Active' || status === 1) return 'نشطة';
    if (status === PlanStatus.Completed || status === 'Completed' || status === 2) return 'مكتملة';
    if (status === PlanStatus.Draft || status === 'Draft' || status === 0) return 'مسودة';
    if (status === PlanStatus.Cancelled || status === 'Cancelled' || status === 3) return 'ملغاة';
    if (status === PlanStatus.Closed || status === 'Closed' || status === 4) return 'مغلقة';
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
    const sessionDaysCount = this.plan?.memorizationSessionDays?.length || 3;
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
    const toArabicDigitsStr = (val: number) => String(val).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
    if (count === 0) return 'لا يوجد';
    if (count === 1) return 'صفحة واحدة';
    if (count === 2) return 'صفحتان';
    if (count >= 3 && count <= 10) return `${toArabicDigitsStr(count)} صفحات`;
    return `${toArabicDigitsStr(count)} صفحة`;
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
