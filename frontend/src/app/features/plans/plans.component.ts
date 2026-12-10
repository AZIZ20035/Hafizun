import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { PlanService } from './services/plan.service';
import { PlanSummary, PlanStatus } from './models/plan.models';
import { formatArabicWeeks } from './utils/plan-estimate.util';
import { PlanWizardStateService } from './services/plan-wizard-state.service';
import { ActivePlanService } from '@core/services/active-plan.service';

@Component({
  selector: 'app-plans',
  standalone: true,
  imports: [CommonModule, RouterLink, ReactiveFormsModule],
  templateUrl: './plans.component.html',
  styleUrl: './plans.component.css'
})
export class PlansComponent implements OnInit, OnDestroy {
  private readonly planService = inject(PlanService);
  private readonly wizardStateService = inject(PlanWizardStateService);
  private readonly activePlanService = inject(ActivePlanService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  plans: PlanSummary[] = [];
  isLoading = true;
  error: string | null = null;

  // Pagination & Filtering state
  searchControl = new FormControl('');
  selectedStatus: string = '';
  selectedWeeks: string = '';
  sortBy: string = 'date';
  sortDirection: string = 'desc';
  page: number = 1;
  pageSize: number = 9;
  totalCount: number = 0;
  totalPages: number = 0;

  isInitialLoad = true;
  isFilterLoading = false;

  private queryParamsSub?: Subscription;

  ngOnInit(): void {
    void this.activePlanService.resolveContext();

    // 1. Subscribe to route query parameters
    this.queryParamsSub = this.route.queryParams.subscribe(params => {
      const searchVal = params['q'] || '';
      const statusVal = params['status'] || '';
      const weeksVal = params['weeks'] || '';
      const sortVal = params['sort'] || 'date';
      const dirVal = params['dir'] || 'desc';
      const pageVal = parseInt(params['page'] || '1', 10);

      if (this.searchControl.value !== searchVal) {
        this.searchControl.setValue(searchVal, { emitEvent: false });
      }

      this.selectedStatus = statusVal;
      this.selectedWeeks = weeksVal;
      this.sortBy = sortVal;
      this.sortDirection = dirVal;
      this.page = isNaN(pageVal) || pageVal < 1 ? 1 : pageVal;

      this.loadPlans();
    });

    // 2. Setup debounced search subscription
    this.searchControl.valueChanges.pipe(
      debounceTime(400),
      distinctUntilChanged()
    ).subscribe(value => {
      this.updateQueryParams({ q: value ? value.trim() : null, page: 1 });
    });
  }

  ngOnDestroy(): void {
    if (this.queryParamsSub) {
      this.queryParamsSub.unsubscribe();
    }
  }

  loadPlans(): void {
    if (this.isInitialLoad) {
      this.isLoading = true;
    } else {
      this.isFilterLoading = true;
    }
    this.error = null;

    this.planService.getAllPlans({
      search: this.searchControl.value || undefined,
      status: this.selectedStatus || undefined,
      remainingWeeksFilter: this.selectedWeeks || undefined,
      sortBy: this.sortBy,
      sortDirection: this.sortDirection,
      page: this.page,
      pageSize: this.pageSize
    }).subscribe({
      next: (response) => {
        const isSuccess = response.isSuccess ?? response.success;
        if (isSuccess && response.data) {
          this.plans = response.data.items || [];
          this.totalCount = response.data.totalCount || 0;
          this.page = response.data.page || 1;
          this.pageSize = response.data.pageSize || 9;
          this.totalPages = response.data.totalPages || 0;

          if (this.page > this.totalPages && this.totalPages > 0) {
            this.onPageChange(1);
          }
        } else {
          this.error = response.message || 'حدث خطأ أثناء تحميل الخطط.';
        }
        this.isLoading = false;
        this.isFilterLoading = false;
        this.isInitialLoad = false;
      },
      error: (err) => {
        console.error('Error fetching plans:', err);
        this.error = 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت وإعادة المحاولة.';
        this.isLoading = false;
        this.isFilterLoading = false;
        this.isInitialLoad = false;
      }
    });
  }

  onStatusChange(status: string): void {
    this.updateQueryParams({ status: status || null, page: 1 });
  }

  onWeeksChange(weeks: string): void {
    this.updateQueryParams({ weeks: weeks || null, page: 1 });
  }

  onSortChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    const value = target.value;
    let sort = 'date';
    let dir = 'desc';

    if (value === 'date-asc') {
      sort = 'date';
      dir = 'asc';
    } else if (value === 'date-desc') {
      sort = 'date';
      dir = 'desc';
    } else if (value === 'weeks-asc') {
      sort = 'remainingWeeks';
      dir = 'asc';
    } else if (value === 'weeks-desc') {
      sort = 'remainingWeeks';
      dir = 'desc';
    }

    this.updateQueryParams({ sort, dir, page: 1 });
  }

  onPageChange(newPage: number): void {
    if (newPage >= 1 && newPage <= this.totalPages) {
      this.updateQueryParams({ page: newPage });
    }
  }

  resetFilters(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.updateQueryParams({
      q: null,
      status: null,
      weeks: null,
      sort: 'date',
      dir: 'desc',
      page: 1
    });
  }

  clearSearch(): void {
    this.searchControl.setValue('');
  }

  private updateQueryParams(params: any): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      queryParamsHandling: 'merge',
      replaceUrl: false
    });
  }

  getPaginationPages(): (number | string)[] {
    const pages: (number | string)[] = [];
    const maxVisible = 5;
    
    if (this.totalPages <= maxVisible) {
      for (let i = 1; i <= this.totalPages; i++) {
        pages.push(i);
      }
    } else {
      pages.push(1);
      
      const start = Math.max(2, this.page - 1);
      const end = Math.min(this.totalPages - 1, this.page + 1);
      
      if (start > 2) {
        pages.push('...');
      }
      
      for (let i = start; i <= end; i++) {
        pages.push(i);
      }
      
      if (end < this.totalPages - 1) {
        pages.push('...');
      }
      
      pages.push(this.totalPages);
    }
    
    return pages;
  }

  getRemainingWeeksText(plan: PlanSummary): string {
    const weeks = plan.remainingWeeks;
    if (weeks === 0) {
      return 'لا توجد أسابيع متبقية';
    }
    return formatArabicWeeks(weeks);
  }

  getMemorizationProgress(plan: PlanSummary): number {
    if (!plan.memorizationSessionCount) return 0;
    return Math.round((plan.completedMemorizationSessionCount / plan.memorizationSessionCount) * 100);
  }

  getReviewProgress(plan: PlanSummary): number {
    if (!plan.reviewTaskCount) return 0;
    return Math.round((plan.completedReviewTaskCount / plan.reviewTaskCount) * 100);
  }

  getNextSessionText(plan: PlanSummary): string {
    const status = plan.status as any;
    if (status === PlanStatus.Completed || status === 'Completed' || status === 2) {
      return 'خطة مكتملة';
    }
    if (status === PlanStatus.Cancelled || status === 'Cancelled' || status === 3) {
      return 'خطة ملغاة';
    }
    if (status === PlanStatus.Closed || status === 'Closed' || status === 4) {
      return 'خطة مغلقة';
    }
    
    const sessionDays = plan.memorizationSessionDays;
    if (!sessionDays || sessionDays.length === 0) {
      return 'غير محدد';
    }

    const today = new Date().getDay(); // 0: Sunday, 1: Monday, etc.
    
    const mapDayEnumToJS = (dayEnum: number): number => {
      if (dayEnum === 0) return 6; // Saturday
      return dayEnum - 1; // Sunday (1 -> 0), Monday (2 -> 1), etc.
    };

    const jsSessionDays = sessionDays.map(d => mapDayEnumToJS(d as number));
    
    if (jsSessionDays.includes(today)) {
      return 'اليوم';
    }
    
    const tomorrow = (today + 1) % 7;
    if (jsSessionDays.includes(tomorrow)) {
      return 'غداً';
    }
    
    for (let i = 2; i < 7; i++) {
      const nextDay = (today + i) % 7;
      if (jsSessionDays.includes(nextDay)) {
        const dayNames: Record<number, string> = {
          0: 'الأحد',
          1: 'الإثنين',
          2: 'الثلاثاء',
          3: 'الأربعاء',
          4: 'الخميس',
          5: 'الجمعة',
          6: 'السبت'
        };
        return `يوم ${dayNames[nextDay]}`;
      }
    }
    
    return 'غير محدد';
  }

  getStatusLabel(status: any): string {
    if (status === PlanStatus.Active || status === 'Active' || status === 1) {
      return 'نشطة';
    }
    if (status === PlanStatus.Completed || status === 'Completed' || status === 2) {
      return 'مكتملة';
    }
    if (status === PlanStatus.Draft || status === 'Draft' || status === 0) {
      return 'مسودة';
    }
    if (status === PlanStatus.Cancelled || status === 'Cancelled' || status === 3) {
      return 'ملغاة';
    }
    if (status === PlanStatus.Closed || status === 'Closed' || status === 4) {
      return 'مغلقة';
    }
    return 'غير معروف';
  }

  getStatusClass(status: any): string {
    if (status === PlanStatus.Active || status === 'Active' || status === 1) {
      return 'status-active';
    }
    if (status === PlanStatus.Completed || status === 'Completed' || status === 2) {
      return 'status-completed';
    }
    if (status === PlanStatus.Draft || status === 'Draft' || status === 0) {
      return 'status-draft';
    }
    if (status === PlanStatus.Closed || status === 'Closed' || status === 4) {
      return 'status-closed';
    }
    return 'status-cancelled';
  }

  isPlanActive(plan: PlanSummary): boolean {
    const currentId = this.activePlanService.currentPlanId();
    return !!currentId && plan.planId === currentId;
  }

  createNewPlan(event?: MouseEvent): void {
    if (event) event.preventDefault();
    this.wizardStateService.resetWizard();
    this.router.navigate(['/plans/create']);
  }

  async onPlanClick(planId: string): Promise<void> {
    console.log('Selecting active plan and navigating to details for ID:', planId);
    await this.activePlanService.selectPlan(planId);
    this.router.navigate(['/app/plans', planId]);
  }

  onEditPlan(planId: string, event: MouseEvent): void {
    event.stopPropagation();
    this.router.navigate(['/plans/edit', planId]);
  }

  getPlanSubtitle(plan: PlanSummary): string {
    const statusStr = this.getStatusLabel(plan.status);
    if (plan.reviewTaskCount && plan.reviewTaskCount > 0) {
      return `حفظ ومراجعة مستمرة • ${statusStr}`;
    }
    return `مسار مخصص • ${statusStr}`;
  }

  get hasActiveFilters(): boolean {
    return !!(this.searchControl.value || this.selectedStatus || this.selectedWeeks);
  }

  toArabicDigits(val: number): string {
    return String(val).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }
}
