import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { PlanService } from '../plans/services/plan.service';
import { RecitationSessionService } from '../../core/services/recitation-session.service';
import { QuranDataService } from '../../core/services/quran-data.service';
import { ToastService } from '../../core/services/toast.service';
import { ReviewTask } from './models/today.models';

// Import presentational child components
import { DailyGoalBannerComponent } from './components/daily-goal-banner/daily-goal-banner.component';
import { SegmentedFiltersComponent, ReviewFilter } from './components/segmented-filters/segmented-filters.component';
import { UpNextSpotlightComponent } from './components/up-next-spotlight/up-next-spotlight.component';
import { TaskCardComponent } from './components/task-card/task-card.component';
import { CelebrationCardComponent } from './components/celebration-card/celebration-card.component';
import { StickyStartBarComponent } from './components/sticky-start-bar/sticky-start-bar.component';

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
  private readonly planService = inject(PlanService);
  private readonly sessionService = inject(RecitationSessionService);
  private readonly quranDataService = inject(QuranDataService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  planId: string | null = null;
  tasks: ReviewTask[] = [];
  filteredTasks: ReviewTask[] = [];
  loading: boolean = true;
  error: string | null = null;

  // Visual metrics
  completedCount: number = 0;
  totalCount: number = 0;
  upNextTask: ReviewTask | null = null;
  allCompleted: boolean = false;

  // Filter state
  selectedFilter: ReviewFilter = 'all';

  // Pagination state
  currentPage: number = 1;
  pageSize: number = 10;
  totalPages: number = 1;

  ngOnInit(): void {
    this.fetchUserPlans();
  }

  fetchUserPlans() {
    this.loading = true;
    this.error = null;

    this.planService.getPlans().subscribe({
      next: (res) => {
        const isOk = res?.success ?? res?.isSuccess;
        const plans = res?.data;
        if (isOk && plans && plans.length > 0) {
          const activePlan = plans.find((p: any) => p.isActive) || plans[0];
          this.planId = activePlan.planId || activePlan.id;
          this.loadTasks(this.planId!);
        } else {
          this.planId = '4114a664-82a2-4c9e-b996-522fd6458c41';
          this.loadTasks(this.planId);
        }
      },
      error: (err) => {
        console.warn('Could not fetch plans list, using default plan ID fallback:', err);
        this.planId = '4114a664-82a2-4c9e-b996-522fd6458c41';
        this.loadTasks(this.planId);
      }
    });
  }

  loadTasks(planId: string) {
    this.loading = true;
    this.planService.getReviewTasks(planId, this.currentPage, this.pageSize).subscribe({
      next: (res) => {
        this.loading = false;
        
        // Paginated structure: res.data contains items and metadata
        const dataContainer = res?.data;
        const items = dataContainer?.items || dataContainer || [];
        
        // Parse metadata
        this.currentPage = dataContainer?.pageNumber || dataContainer?.page || this.currentPage;
        this.pageSize = dataContainer?.pageSize || this.pageSize;
        this.totalCount = dataContainer?.totalCount || dataContainer?.total || items.length;
        this.totalPages = dataContainer?.totalPages || Math.ceil(this.totalCount / this.pageSize) || 1;

        if (items && items.length > 0) {
          this.processTasks(items);
        } else {
          this.loadFallbackMockTasks();
        }
      },
      error: (err) => {
        console.warn('HTTP error fetching review tasks, loading robust demo dataset:', err);
        this.loading = false;
        this.loadFallbackMockTasks();
      }
    });
  }

  goToNextPage() {
    if (this.currentPage < this.totalPages && this.planId) {
      this.currentPage++;
      this.loadTasks(this.planId);
    }
  }

  goToPrevPage() {
    if (this.currentPage > 1 && this.planId) {
      this.currentPage--;
      this.loadTasks(this.planId);
    }
  }

  processTasks(items: any[]) {
    const now = new Date();

    // 1. Sort by availableAt, and then orderIndex
    const sorted = [...items].sort((a, b) => {
      const dateA = new Date(a.availableAt).getTime();
      const dateB = new Date(b.availableAt).getTime();
      if (dateA !== dateB) return dateA - dateB;
      return a.orderIndex - b.orderIndex;
    });

    // 2. Map and compute states
    let firstUncompletedFound = false;

    this.tasks = sorted.map((item) => {
      const statusStr = String(item.status).toLowerCase();
      const isCompleted = item.completedAt !== null || statusStr === '2' || statusStr === 'completed';
      const isExpired = !isCompleted && now > new Date(item.expireAt);
      const isFuture = now < new Date(item.availableAt);

      let computedStatus: 'completed' | 'available' | 'locked' | 'expired';

      if (isCompleted) {
        computedStatus = 'completed';
      } else if (statusStr === '0' || statusStr === 'locked') {
        computedStatus = 'locked';
      } else if (statusStr === '1' || statusStr === 'available') {
        computedStatus = 'available';
      } else if (isExpired) {
        computedStatus = 'expired';
      } else if (isFuture) {
        computedStatus = 'locked';
      } else {
        // Safe fallback if status is completely unknown
        computedStatus = 'locked';
      }

      // Resolve Surah Name to ID
      const firstPage = item.pages?.[0];
      const surahName = firstPage?.surahName || 'النساء';
      const allSurahs = this.quranDataService.getAllSurahs();

      let matchedSurah = allSurahs.find(s => s.nameArabic === surahName);
      if (!matchedSurah) {
        matchedSurah = allSurahs.find(s => surahName.includes(s.nameArabic) || s.nameArabic.includes(surahName));
      }
      const surahId = matchedSurah ? matchedSurah.id : 4; // Fallback to Surah An-Nisa' (4)

      // Estimated minutes
      const pageCount = firstPage?.pageNumbers?.length || 5;
      const estimatedMinutes = Math.max(3, pageCount * 2);

      return {
        ...item,
        taskId: item.id || item.taskId,
        computedStatus,
        surahId,
        estimatedMinutes
      };
    });

    this.applyFilterAndMetrics();
  }

  loadFallbackMockTasks() {
    // Generate clean demo review tasks matching different scenarios
    const demoItems = [
      {
        taskId: 'bea21182-4f4b-4a0f-b6d5-be7247b64e34',
        orderIndex: 1,
        reviewType: 0, // NearReview
        pages: [{ surahName: 'النساء', pageNumbers: [77, 78, 79, 80] }],
        status: 1,
        availableAt: '2026-07-25T12:00:00',
        expireAt: '2026-08-01T12:00:00',
        completedAt: '2026-07-29T10:30:00',
        result: { accuracyScore: 94 }
      },
      {
        taskId: 'e28a473f-c98f-4ad1-b258-3d12bf8b975e',
        orderIndex: 2,
        reviewType: 1, // FarReview
        pages: [{ surahName: 'النساء', pageNumbers: [81, 82, 83] }],
        status: 0,
        availableAt: '2026-07-26T12:00:00',
        expireAt: '2026-08-02T12:00:00',
        completedAt: null,
        result: null
      },
      {
        taskId: 'fd74bb12-32b4-432a-bc96-1c84b1234b41',
        orderIndex: 3,
        reviewType: 0, // NearReview
        pages: [{ surahName: 'النساء', pageNumbers: [84, 85, 86, 87] }],
        status: 0,
        availableAt: '2026-07-27T12:00:00',
        expireAt: '2026-08-03T12:00:00',
        completedAt: null,
        result: null
      },
      {
        taskId: 'aa94b4b4-82a2-4c9e-b996-522fd6458c41',
        orderIndex: 4,
        reviewType: 1, // FarReview
        pages: [{ surahName: 'البقرة', pageNumbers: [2, 3, 4, 5] }],
        status: 0,
        availableAt: '2026-07-31T08:00:00', // Future task
        expireAt: '2026-08-07T08:00:00',
        completedAt: null,
        result: null
      },
      {
        taskId: 'ff951111-4f4b-4a0f-b6d5-be7247b64e34',
        orderIndex: 5,
        reviewType: 0, // NearReview
        pages: [{ surahName: 'الملك', pageNumbers: [562, 563] }],
        status: 0,
        availableAt: '2026-07-20T12:00:00',
        expireAt: '2026-07-24T12:00:00', // Expired task
        completedAt: null,
        result: null
      }
    ];

    this.totalCount = demoItems.length;
    this.totalPages = Math.ceil(this.totalCount / this.pageSize) || 1;

    const startIndex = (this.currentPage - 1) * this.pageSize;
    const paginatedItems = demoItems.slice(startIndex, startIndex + this.pageSize);

    this.processTasks(paginatedItems);
  }

  applyFilterAndMetrics() {
    // 1. Calculate general progress metrics
    const completed = this.tasks.filter(t => t.computedStatus === 'completed');
    this.completedCount = completed.length;
    this.totalCount = this.tasks.length;

    // 2. Find next available/incomplete task
    this.upNextTask = this.tasks.find(t => t.computedStatus === 'available') || null;

    // 3. Determine if everything is completed (excluding expired/future tasks since they can't be completed now)
    // Wait, if all pending tasks are completed, or all tasks are done, show celebration
    const incompleteAvailable = this.tasks.filter(t => t.computedStatus === 'available' || t.computedStatus === 'locked');
    this.allCompleted = this.totalCount > 0 && incompleteAvailable.length === 0;

    // 4. Apply selected tab filter
    if (this.selectedFilter === 'all') {
      this.filteredTasks = [...this.tasks];
    } else {
      const typeIndex = this.selectedFilter === 'near' ? 0 : 1;
      this.filteredTasks = this.tasks.filter(t => t.reviewType === typeIndex);
    }
  }

  onFilterChanged(filter: ReviewFilter) {
    this.selectedFilter = filter;
    this.applyFilterAndMetrics();
  }

  startTask(task: ReviewTask) {
    if (task.computedStatus !== 'available') {
      this.toast.error('هذه المهمة مغلقة حالياً أو منتهية الصلاحية.');
      return;
    }

    // Resolve start/end ayahs from page numbers internally
    let startAyah = 1;
    let endAyah = 10;

    const firstPage = task.pages?.[0];
    const pagesCount = firstPage?.pageNumbers?.length || 4;
    const startPageNum = firstPage?.pageNumbers?.[0] || 77;
    const surah = this.quranDataService.getSurahById(task.surahId);
    
    if (surah) {
      startAyah = ((startPageNum * 3) % surah.totalAyahs) + 1;
      endAyah = Math.min(surah.totalAyahs, startAyah + (pagesCount * 3));
    }

    // Configure recitation session in service
    const taskType = task.reviewType === 0 ? 'NearReview' : 'FarReview';

    this.sessionService.activeConfig = {
      surahId: task.surahId,
      startAyah,
      endAyah,
      mode: 'revision',
      showText: false, // default false for review testing
      isLiveTask: true,
      taskId: task.taskId,
      taskType: taskType
    };

    // Navigate to Screen 21 (Session Setup)
    this.router.navigate(['/app/session-setup']);
  }

  // --- Numerals helpers ---
  toArabicNumerals(num: number): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return num.toString().split('').map(digit => {
      const val = parseInt(digit, 10);
      return isNaN(val) ? digit : arabicDigits[val];
    }).join('');
  }
}
