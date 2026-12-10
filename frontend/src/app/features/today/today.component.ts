import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PlanService } from '../plans/services/plan.service';
import { ActivePlanService } from '@core/services/active-plan.service';
import { QuranDataService } from '../../core/services/quran-data.service';
import { QuranMetadataService } from '../plans/services/quran-metadata.service';
import { SurahMetadata } from '../plans/models/plan-wizard.models';
import { ToastService } from '../../core/services/toast.service';
import { TodayTask, ReviewFilter } from './models/today.models';
import { PlanMemorizationSession, PlanReviewTask, GetPlanDetailsResponse, PlanStatus, PlanItemStatus, ReviewType } from '../plans/models/plan.models';
import { toEgyptDateString, formatEgyptShortDate } from '../plans/utils/egypt-date.util';

// Import presentational child components
import { DailyGoalBannerComponent } from './components/daily-goal-banner/daily-goal-banner.component';
import { SegmentedFiltersComponent } from './components/segmented-filters/segmented-filters.component';
import { UpNextSpotlightComponent } from './components/up-next-spotlight/up-next-spotlight.component';
import { TaskCardComponent } from './components/task-card/task-card.component';
import { CelebrationCardComponent } from './components/celebration-card/celebration-card.component';
import { StickyStartBarComponent } from './components/sticky-start-bar/sticky-start-bar.component';

export interface JourneyGraphNode {
  stepNumber: number;
  title: string;
  surahName: string;
  pagesDisplay: string;
  status: 'active' | 'completed' | 'upcoming' | 'locked';
  statusLabel: string;
  task: TodayTask | null;
  alignment: 'right' | 'left' | 'center';
  nodeType: 'start' | 'memorization' | 'near' | 'far' | 'milestone';
}

@Component({
  selector: 'app-today',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    DailyGoalBannerComponent,
    SegmentedFiltersComponent,
    UpNextSpotlightComponent,
    TaskCardComponent,
    CelebrationCardComponent,
    StickyStartBarComponent
  ],
  templateUrl: './today.component.html',
  styleUrl: './today.component.css'
})
export class TodayComponent implements OnInit {
  protected readonly Math = Math;

  private readonly planService = inject(PlanService);
  private readonly activePlan = inject(ActivePlanService);
  private readonly quranDataService = inject(QuranDataService);
  private readonly quranMetadataService = inject(QuranMetadataService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  planId: string | null = null;
  planName: string = 'الخطة الحالية';
  surahsMetadata: SurahMetadata[] = [];

  allTasks: TodayTask[] = [];
  filteredTasks: TodayTask[] = [];
  memorizationTasksList: TodayTask[] = [];
  nearReviewTasksList: TodayTask[] = [];
  farReviewTasksList: TodayTask[] = [];
  journeyGraphNodes: JourneyGraphNode[] = [];

  loading: boolean = true;
  error: string | null = null;

  // Breakdown counts
  memorizationCompleted: number = 0;
  memorizationTotal: number = 0;
  reviewCompleted: number = 0;
  reviewTotal: number = 0;
  overallCompleted: number = 0;
  overallTotal: number = 0;
  totalEstimatedMinutes: number = 0;

  get overallProgressPercentage(): number {
    if (!this.overallTotal || this.overallTotal === 0) return 0;
    return Math.min(100, Math.round((this.overallCompleted / this.overallTotal) * 100));
  }

  // Filter Counts
  countAll: number = 0;
  countMemorization: number = 0;
  countNear: number = 0;
  countFar: number = 0;

  upNextTask: TodayTask | null = null;
  allCompleted: boolean = false;
  hasNoTasksToday: boolean = false;

  // View mode state ('snake' = Serpentine Snake Path, 'bento' = Bento Grid Normal View)
  viewMode: 'snake' | 'bento' = 'bento';

  setViewMode(mode: 'snake' | 'bento') {
    this.viewMode = mode;
    if (mode === 'snake' && this.selectedFilter !== 'all') {
      this.selectedFilter = 'all';
      this.applyFilterAndMetrics();
    }
  }

  // Floating / Draggable Progress Card State (for Snake Mode)
  isDragging: boolean = false;
  isCollapsed: boolean = false;
  dragPosition: { x: number; y: number } | null = null;
  private _dragStartMouse = { x: 0, y: 0 };
  private _dragStartCard = { x: 0, y: 0 };
  private _dragMoved = false;

  private readonly _onMouseMove = (e: MouseEvent) => this._handleMouseMove(e);
  private readonly _onMouseUp = () => this._handleMouseUp();
  private readonly _onTouchMove = (e: TouchEvent) => this._handleTouchMove(e);
  private readonly _onTouchEnd = () => this._handleTouchEnd();

  toggleCollapse(): void {
    if (this._dragMoved) return;
    this.isCollapsed = !this.isCollapsed;
  }

  onDragMouseDown(event: MouseEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    this._startDrag(event.clientX, event.clientY);
    document.addEventListener('mousemove', this._onMouseMove);
    document.addEventListener('mouseup', this._onMouseUp);
  }

  private _handleMouseMove(event: MouseEvent): void {
    this._moveDrag(event.clientX, event.clientY);
  }

  private _handleMouseUp(): void {
    this._endDrag();
    document.removeEventListener('mousemove', this._onMouseMove);
    document.removeEventListener('mouseup', this._onMouseUp);
  }

  onDragTouchStart(event: TouchEvent): void {
    if (event.touches.length !== 1) return;
    const t = event.touches[0];
    this._startDrag(t.clientX, t.clientY);
    document.addEventListener('touchmove', this._onTouchMove, { passive: false });
    document.addEventListener('touchend', this._onTouchEnd);
  }

  private _handleTouchMove(event: TouchEvent): void {
    if (event.touches.length === 1) {
      event.preventDefault();
      this._moveDrag(event.touches[0].clientX, event.touches[0].clientY);
    }
  }

  private _handleTouchEnd(): void {
    this._endDrag();
    document.removeEventListener('touchmove', this._onTouchMove);
    document.removeEventListener('touchend', this._onTouchEnd);
  }

  private _startDrag(mx: number, my: number): void {
    const pos = this.dragPosition;
    this._dragStartMouse.x = mx;
    this._dragStartMouse.y = my;
    this._dragStartCard.x = pos?.x ?? (window.innerWidth - 330);
    this._dragStartCard.y = pos?.y ?? 130;
    this._dragMoved = false;
    this.isDragging = true;
  }

  private _moveDrag(mx: number, my: number): void {
    const dx = mx - this._dragStartMouse.x;
    const dy = my - this._dragStartMouse.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) this._dragMoved = true;

    const cardW = 310;
    const cardH = this.isCollapsed ? 65 : 200;
    const newX = Math.max(10, Math.min(window.innerWidth - cardW - 10, this._dragStartCard.x + dx));
    const newY = Math.max(10, Math.min(window.innerHeight - cardH - 10, this._dragStartCard.y + dy));

    this.dragPosition = { x: newX, y: newY };
  }

  private _endDrag(): void {
    this.isDragging = false;
  }

  // Filter state
  selectedFilter: ReviewFilter = 'all';

  // Pagination state
  currentPage: number = 1;
  pageSize: number = 10;
  totalPages: number = 1;

  // Greeting
  greetingText: string = 'أهلاً بك';
  currentHijriDateText: string = '';

  ngOnInit(): void {
    this.initGreeting();
    void this.bootstrapFromActivePlan();
  }

  private initGreeting(): void {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) {
      this.greetingText = 'صباح الخير والبركة';
    } else if (hour >= 12 && hour < 18) {
      this.greetingText = 'مساء الخير والنور';
    } else {
      this.greetingText = 'أهلاً بك وطاب مساؤك';
    }

    try {
      this.currentHijriDateText = new Intl.DateTimeFormat('ar-SA-u-ca-islamic', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }).format(new Date());
    } catch {
      this.currentHijriDateText = 'اليوم المبارك';
    }
  }

  private async bootstrapFromActivePlan(): Promise<void> {
    this.loading = true;
    this.error = null;

    const state = await this.activePlan.resolveContext();
    if (state !== 'ok' || !this.activePlan.currentPlanId()) {
      this.loading = false;
      await this.router.navigateByUrl(
        state === 'no-plans' ? '/app/no-plans' : '/app/select-plan',
      );
      return;
    }

    this.planId = this.activePlan.currentPlanId();
    this.loadTodayData(this.planId!);
  }

  loadTodayData(planId: string) {
    this.loading = true;

    forkJoin({
      planRes: this.planService.getPlanById(planId).pipe(
        catchError(err => {
          console.warn('Error fetching plan details:', err);
          return of(null);
        })
      ),
      reviewRes: this.planService.getReviewTasks(planId, 1, 50).pipe(
        catchError(err => {
          console.warn('Error fetching review tasks:', err);
          return of(null);
        })
      ),
      metadataRes: this.quranMetadataService.getQuranMetadata().pipe(
        catchError(err => {
          console.warn('Error fetching Quran metadata:', err);
          return of(null);
        })
      )
    }).subscribe({
      next: ({ planRes, reviewRes, metadataRes }) => {
        this.loading = false;
        this.surahsMetadata = metadataRes?.surahs || [];

        const planData = planRes?.data;
        if (planData?.planName) {
          this.planName = planData.planName;
        }

        const rawSessions: PlanMemorizationSession[] = planData?.memorizationSessions || [];
        
        // Use planData.reviewTasks as primary source (matches PlanDetailsComponent), fallback to reviewRes
        const planReviewTasks: PlanReviewTask[] = planData?.reviewTasks || [];
        const reviewDataContainer = reviewRes?.data;
        const pagedReviewItems: PlanReviewTask[] = reviewDataContainer?.items || (Array.isArray(reviewDataContainer) ? reviewDataContainer : []);

        const sourceReviewItems = planReviewTasks.length > 0 ? planReviewTasks : pagedReviewItems;
        
        // Deduplicate review tasks by taskId / orderIndex
        const seenReviewKeys = new Set<string>();
        const rawReviewItems: PlanReviewTask[] = [];
        for (const rt of sourceReviewItems) {
          if (!rt) continue;
          const key = rt.taskId || `order-${rt.orderIndex}-${rt.reviewType}`;
          if (!seenReviewKeys.has(key)) {
            seenReviewKeys.add(key);
            rawReviewItems.push(rt);
          }
        }

        if (rawSessions.length > 0 || rawReviewItems.length > 0) {
          this.processRawTasks(planData, rawSessions, rawReviewItems);
        } else {
          this.allTasks = [];
          this.applyFilterAndMetrics();
        }
      },
      error: (err) => {
        console.warn('HTTP error fetching today dataset:', err);
        this.loading = false;
        this.allTasks = [];
        this.applyFilterAndMetrics();
      }
    });
  }

  private processRawTasks(planData: GetPlanDetailsResponse | undefined, sessions: PlanMemorizationSession[], reviewItems: PlanReviewTask[]) {
    const allSurahs = this.quranDataService.getAllSurahs();
    const now = new Date();
    const todayEgyptStr = toEgyptDateString(now);
    const nowUtc = now.getTime();

    const isPlanClosed = (planData?.status as any) === PlanStatus.Closed || 
                         (planData?.status as any) === 4 || 
                         (planData?.status as any) === 'Closed';

    // =========================================================================
    // 1. MEMORIZATION SESSIONS (Backend Egypt DateTime Rules)
    // =========================================================================
    const memorizationTasks: TodayTask[] = [];

    // Filter only sessions that belong to Today:
    // - Completed today in Egypt date
    // - Available today (when not closed, matching ExpireAt Egypt day on initial attempt, or within [AvailableAt, ExpireAt] on retry window)
    const activeOrCompletedSessions = sessions.filter(sess => {
      const isComp = sess.status === PlanItemStatus.Completed || 
                     (sess.status as any) === 'Completed' || 
                     (sess.status as any) === 2 || 
                     sess.completedAt != null;

      if (isComp) {
        return !!(sess.completedAt && toEgyptDateString(sess.completedAt) === todayEgyptStr);
      }

      if (isPlanClosed) return false;

      const isAvail = sess.status === PlanItemStatus.Available || 
                      (sess.status as any) === 'Available' || 
                      (sess.status as any) === 1;
      if (!isAvail) return false;

      const isFirstAttempt = sess.isFirstAttemptWindow !== false;
      const expireEgyptStr = sess.expireAt ? toEgyptDateString(sess.expireAt) : null;
      const availableEgyptStr = sess.availableAt ? toEgyptDateString(sess.availableAt) : null;
      const expireUtc = sess.expireAt ? new Date(sess.expireAt).getTime() : null;
      const availableUtc = sess.availableAt ? new Date(sess.availableAt).getTime() : null;

      if (isFirstAttempt) {
        // Initial attempt: recitation can only start on the ExpireAt Egypt local day
        if (expireEgyptStr && todayEgyptStr) {
          return todayEgyptStr === expireEgyptStr && (!expireUtc || nowUtc <= expireUtc);
        }
        return true;
      } else {
        // Retry/recovery window (isFirstAttempt == false):
        // Allowed whenever AvailableAt <= now <= ExpireAt in Egypt timezone
        if (expireUtc && nowUtc > expireUtc) return false;
        if (availableUtc && nowUtc < availableUtc) return false;
        if (todayEgyptStr && availableEgyptStr && expireEgyptStr) {
          return todayEgyptStr >= availableEgyptStr && todayEgyptStr <= expireEgyptStr;
        }
        return true;
      }
    });

    activeOrCompletedSessions.forEach((sess, idx) => {
      const isComp = sess.status === PlanItemStatus.Completed || 
                     (sess.status as any) === 'Completed' || 
                     (sess.status as any) === 2 || 
                     sess.completedAt != null;
      const pages = sess.pages || [];
      const firstPage = pages[0] || 1;
      
      let matchedSurah = this.surahsMetadata.find(s => firstPage >= s.startPage && firstPage <= s.endPage);
      let surahName = matchedSurah 
        ? (matchedSurah.nameArabic.startsWith('سورة') ? matchedSurah.nameArabic : `سورة ${matchedSurah.nameArabic}`)
        : 'سورة الفاتحة';
      let surahId = matchedSurah ? matchedSurah.id : 1;

      if (!matchedSurah) {
        const fallbackSurah = allSurahs.find(s => s.nameArabic === surahName);
        if (fallbackSurah) {
          surahId = fallbackSurah.id;
        }
      }

      const pagesDisplay = pages.length > 1
        ? `الصفحات ${this.toArabicNumerals(pages[0])} - ${this.toArabicNumerals(pages[pages.length - 1])}`
        : (pages.length === 1 ? `صفحة ${this.toArabicNumerals(pages[0])}` : '');

      memorizationTasks.push({
        id: sess.sessionId || `session-${sess.orderIndex ?? idx}`,
        type: 'memorization',
        reviewType: 'memorization',
        orderIndex: sess.orderIndex ?? (idx + 1),
        title: 'ورد الحفظ الجديد',
        surahName,
        surahId,
        pages,
        pagesDisplay,
        status: isComp ? 'completed' : 'available',
        availableAt: sess.availableAt || undefined,
        expireAt: sess.expireAt || undefined,
        completedAt: sess.completedAt || undefined,
        estimatedMinutes: Math.max(3, pages.length * 4),
        sessionId: sess.sessionId,
        rawItem: sess
      });
    });

    // =========================================================================
    // 2. REVIEW TASKS (Strict Backend Status: Available = 1, Completed Today = 2)
    // =========================================================================
    const reviewTasks: TodayTask[] = [];

    // Filter review items that are Active/Available or Completed Today (consistent with PlanDetailsComponent)
    const activeOrCompletedReviews = reviewItems.filter(rev => {
      const isComp = rev.completedAt != null || String(rev.status) === '2' || String(rev.status).toLowerCase() === 'completed';
      if (isComp) {
        return !!(rev.completedAt && toEgyptDateString(rev.completedAt) === todayEgyptStr);
      }

      if (isPlanClosed) return false;

      const availableDate = rev.availableAt ? new Date(rev.availableAt) : null;
      const expireDate = rev.expireAt ? new Date(rev.expireAt) : null;

      // Date gating matching PlanDetailsComponent:
      if (availableDate || expireDate) {
        let isAvailable = true;
        if (availableDate && now < availableDate) {
          isAvailable = false;
        }
        if (expireDate && now > expireDate) {
          isAvailable = false;
        }
        return isAvailable;
      }

      // Status fallback if no date bounds provided
      const isAvail = (rev.status === PlanItemStatus.Available || String(rev.status) === '1' || String(rev.status).toLowerCase() === 'available');
      return isAvail;
    });

    activeOrCompletedReviews.forEach(rev => {
      const isCompleted = rev.completedAt !== null || String(rev.status).toLowerCase() === 'completed' || String(rev.status) === '2';
      const typeVal = rev.reviewType;
      const isNear = typeVal === ReviewType.NearReview || 
                     (typeVal as any) === 0 || 
                     String(typeVal || '').toLowerCase().includes('near');

      // Extract flat list of page numbers
      const flatPages: number[] = [];
      if (rev.pages && rev.pages.length > 0) {
        rev.pages.forEach((p: any) => {
          if (typeof p === 'number') {
            flatPages.push(p);
          } else if (p && p.pageNumbers) {
            flatPages.push(...p.pageNumbers);
          }
        });
      }

      let surahNames = '';
      if (rev.pages && rev.pages.length > 0) {
        surahNames = rev.pages
          .map((p: any) => typeof p === 'number' ? '' : p.surahName)
          .filter((name: string) => !!name)
          .join(' • ');
      }

      const startPage = flatPages.length > 0 ? Math.min(...flatPages) : 0;
      const endPage = flatPages.length > 0 ? Math.max(...flatPages) : 0;

      if (!surahNames && this.surahsMetadata.length > 0 && startPage > 0 && endPage > 0) {
        const overlapping = this.surahsMetadata.filter(s => s.startPage <= endPage && s.endPage >= startPage);
        if (overlapping.length > 0) {
          surahNames = overlapping.map(s => s.nameArabic || s.name).join(' • ');
        }
      }

      if (!surahNames) {
        surahNames = startPage > 0 ? `الصفحات ${this.toArabicNumerals(startPage)} - ${this.toArabicNumerals(endPage)}` : (isNear ? 'مراجعة قريبة' : 'مراجعة بعيدة');
      } else {
        if (!surahNames.startsWith('سورة') && !surahNames.startsWith('جزء') && !surahNames.startsWith('الصفحات')) {
          surahNames = `سورة ${surahNames}`;
        }
      }

      let matchedSurah = allSurahs.find(s => s.nameArabic === surahNames);
      if (!matchedSurah) {
        matchedSurah = allSurahs.find(s => surahNames.includes(s.nameArabic) || s.nameArabic.includes(surahNames));
      }
      const surahId = matchedSurah ? matchedSurah.id : 1;

      const pagesDisplay = flatPages.length > 1
        ? `الصفحات ${this.toArabicNumerals(flatPages[0])} - ${this.toArabicNumerals(flatPages[flatPages.length - 1])}`
        : (flatPages.length === 1 ? `صفحة ${this.toArabicNumerals(flatPages[0])}` : '');

      const resObj = rev.result as any;
      const accuracyScore = typeof resObj === 'object' && resObj !== null 
        ? resObj.accuracyScore 
        : (typeof resObj === 'number' ? resObj : undefined);

      reviewTasks.push({
        id: rev.taskId || `task-${rev.orderIndex}-${isNear ? 'near' : 'far'}`,
        type: 'review',
        reviewType: isNear ? 'near' : 'far',
        orderIndex: rev.orderIndex ?? 1,
        title: isNear ? 'مراجعة قريبة' : 'مراجعة بعيدة',
        surahName: surahNames,
        surahId,
        pages: flatPages,
        pagesDisplay,
        status: isCompleted ? 'completed' : 'available',
        availableAt: rev.availableAt,
        expireAt: rev.expireAt,
        completedAt: rev.completedAt,
        estimatedMinutes: Math.max(3, flatPages.length * 2),
        accuracyScore,
        taskId: rev.taskId,
        rawItem: rev
      });
    });

    // Deduplicate tasks by logical identity (type + reviewType + pages)
    const sortedRawTasks = [...memorizationTasks, ...reviewTasks].sort((a, b) => {
      if (a.status === 'completed' && b.status !== 'completed') return -1;
      if (a.status !== 'completed' && b.status === 'completed') return 1;
      if (a.status === 'available' && b.status !== 'available') return -1;
      if (a.status !== 'available' && b.status === 'available') return 1;
      return a.orderIndex - b.orderIndex;
    });

    const seenTaskKeys = new Set<string>();
    const combinedTasks: TodayTask[] = [];

    for (const t of sortedRawTasks) {
      const logicalKey = `${t.type}_${t.reviewType}_${t.pagesDisplay || t.pages.join(',')}`;
      if (!seenTaskKeys.has(logicalKey)) {
        seenTaskKeys.add(logicalKey);
        combinedTasks.push(t);
      }
    }

    this.allTasks = combinedTasks.sort((a, b) => {
      if (a.status === 'available' && b.status !== 'available') return -1;
      if (a.status !== 'available' && b.status === 'available') return 1;
      return a.orderIndex - b.orderIndex;
    });

    this.applyFilterAndMetrics();
  }

  private toDateOnlyString(d: Date): string {
    return toEgyptDateString(d) || `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }

  applyFilterAndMetrics() {
    // 1. Memorization tasks
    this.memorizationTasksList = this.allTasks.filter(t => t.type === 'memorization');
    this.memorizationTotal = this.memorizationTasksList.length;
    this.memorizationCompleted = this.memorizationTasksList.filter(t => t.status === 'completed').length;

    // 2. Review tasks
    const revTasks = this.allTasks.filter(t => t.type === 'review');
    this.nearReviewTasksList = this.allTasks.filter(t => t.reviewType === 'near');
    this.farReviewTasksList = this.allTasks.filter(t => t.reviewType === 'far');

    this.reviewTotal = revTasks.length;
    this.reviewCompleted = revTasks.filter(t => t.status === 'completed').length;

    // 3. Overall counts
    this.overallTotal = this.allTasks.length;
    this.overallCompleted = this.allTasks.filter(t => t.status === 'completed').length;

    // 4. Tab filter counts
    this.countAll = this.allTasks.length;
    this.countMemorization = this.memorizationTasksList.length;
    this.countNear = this.nearReviewTasksList.length;
    this.countFar = this.farReviewTasksList.length;

    // 5. Apply current tab filter for task list
    if (this.selectedFilter === 'all') {
      this.filteredTasks = [...this.allTasks];
    } else if (this.selectedFilter === 'memorization') {
      this.filteredTasks = this.allTasks.filter(t => t.type === 'memorization');
    } else if (this.selectedFilter === 'near') {
      this.filteredTasks = this.allTasks.filter(t => t.reviewType === 'near');
    } else if (this.selectedFilter === 'far') {
      this.filteredTasks = this.allTasks.filter(t => t.reviewType === 'far');
    }

    // 6. Up next task (first available task matching selected filter)
    this.upNextTask = this.filteredTasks.find(t => t.status === 'available') || null;

    // 7. Total estimated minutes for remaining pending tasks
    const pendingTasks = this.allTasks.filter(t => t.status === 'available');
    this.totalEstimatedMinutes = pendingTasks.reduce((acc, t) => acc + (t.estimatedMinutes || 5), 0);

    // 8. Check if user has no tasks today or completed everything
    this.hasNoTasksToday = this.overallTotal === 0;
    this.allCompleted = this.overallTotal > 0 && pendingTasks.length === 0;

    // 9. Build Interactive Graph Nodes for today's tasks
    this.buildJourneyGraphNodes();

    // Pagination calculations
    this.totalPages = Math.ceil(this.filteredTasks.length / this.pageSize) || 1;
  }

  // Modal details state
  selectedTaskForModal: TodayTask | null = null;
  isModalOpen: boolean = false;

  openTaskModal(task: TodayTask | null) {
    if (!task) return;
    this.selectedTaskForModal = task;
    this.isModalOpen = true;
  }

  closeTaskModal() {
    this.isModalOpen = false;
    this.selectedTaskForModal = null;
  }

  startTaskFromModal() {
    if (this.selectedTaskForModal) {
      const task = this.selectedTaskForModal;
      this.closeTaskModal();
      this.startTask(task);
    }
  }

  // Dynamic SVG Serpentine Path Generator
  snakePathD: string = 'M 400 50 C 650 150, 650 300, 400 400 C 150 500, 150 650, 400 750';
  snakeViewBoxHeight: number = 900;
  activeNodeStep: number = 1;

  private generateSnakePathSvg(): void {
    const totalNodes = this.journeyGraphNodes.length;
    if (totalNodes <= 1) {
      this.snakePathD = 'M 400 70 L 400 350';
      this.snakeViewBoxHeight = 450;
      return;
    }

    const rowHeight = 140;
    this.snakeViewBoxHeight = totalNodes * rowHeight;

    const points: { x: number; y: number }[] = this.journeyGraphNodes.map((node, i) => {
      let x = 400;
      if (node.alignment === 'right') x = 470;
      if (node.alignment === 'left') x = 330;
      const y = i * rowHeight + rowHeight / 2;
      return { x, y };
    });

    let path = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p1 = points[i];
      const p2 = points[i + 1];
      const midY = (p1.y + p2.y) / 2;
      path += ` C ${p1.x} ${midY}, ${p2.x} ${midY}, ${p2.x} ${p2.y}`;
    }

    this.snakePathD = path;

    const activeNode = this.journeyGraphNodes.find(n => n.status === 'active');
    this.activeNodeStep = activeNode ? activeNode.stepNumber : (this.allCompleted ? totalNodes - 1 : 1);
  }

  private buildJourneyGraphNodes() {
    this.journeyGraphNodes = [];

    // 1. Start Node (نقطة الانطلاق)
    this.journeyGraphNodes.push({
      stepNumber: 0,
      title: 'نقطة الانطلاق',
      surahName: 'مطلع اليوم',
      pagesDisplay: 'بسم الله أبدأ',
      status: this.overallCompleted > 0 ? 'completed' : 'active',
      statusLabel: 'بداية الورد',
      task: null,
      alignment: 'center',
      nodeType: 'start'
    });

    const tasksToDisplay = this.allTasks;

    // 2. Task Nodes with serpentine alternating alignments (Right -> Left -> Right -> Left...)
    tasksToDisplay.forEach((task, idx) => {
      const isComp = task.status === 'completed';
      const isAct = task.status === 'available';
      const alignment: 'right' | 'left' | 'center' = (idx % 2 === 0) ? 'right' : 'left';

      let nodeType: 'memorization' | 'near' | 'far' = 'memorization';
      if (task.type === 'memorization') {
        nodeType = 'memorization';
      } else if (task.reviewType === 'near') {
        nodeType = 'near';
      } else {
        nodeType = 'far';
      }

      this.journeyGraphNodes.push({
        stepNumber: idx + 1,
        title: task.type === 'memorization' ? 'ورد الحفظ الجديد' : (task.reviewType === 'near' ? 'مراجعة قريبة' : 'مراجعة بعيدة'),
        surahName: task.surahName,
        pagesDisplay: task.pagesDisplay,
        status: isComp ? 'completed' : (isAct ? 'active' : 'upcoming'),
        statusLabel: isComp ? 'مكتمل' : 'مستحق للبدء',
        task,
        alignment,
        nodeType
      });
    });

    // 3. Milestone Goal Node at end of snake path
    this.journeyGraphNodes.push({
      stepNumber: this.journeyGraphNodes.length,
      title: 'هدف اليوم المبارك',
      surahName: 'ختام الورد',
      pagesDisplay: `${this.toArabicNumerals(this.overallCompleted)} من ${this.toArabicNumerals(this.overallTotal)} مكتمل`,
      status: this.allCompleted ? 'completed' : 'upcoming',
      statusLabel: this.allCompleted ? 'تم الإنجاز بنجاح ✦' : 'غاية اليوم',
      task: null,
      alignment: 'center',
      nodeType: 'milestone'
    });

    // Generate dynamic SVG path for nodes
    this.generateSnakePathSvg();
  }

  onFilterChanged(filter: ReviewFilter) {
    this.selectedFilter = filter;
    this.currentPage = 1;
    this.applyFilterAndMetrics();
  }

  goToNextPage() {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
    }
  }

  goToPrevPage() {
    if (this.currentPage > 1) {
      this.currentPage--;
    }
  }

  startTask(task: TodayTask) {
    if (task.status !== 'available') {
      this.toast.error('هذه المهمة غير متاحة حالياً.');
      return;
    }

    if (!this.planId) {
      this.toast.error('لم يتم تحديد خطة فعالة.');
      return;
    }

    if (task.type === 'memorization' && task.sessionId) {
      void this.router.navigate(['/app/plans', this.planId, 'sessions', task.sessionId]);
    } else if (task.type === 'review' && task.taskId) {
      void this.router.navigate(['/app/plans', this.planId, 'review-tasks', task.taskId]);
    } else {
      this.toast.error('تعذر فتح تفاصيل الجلسة.');
    }
  }

  toArabicNumerals(num: number): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return num.toString().split('').map(digit => {
      const val = parseInt(digit, 10);
      return isNaN(val) ? digit : arabicDigits[val];
    }).join('');
  }
}
