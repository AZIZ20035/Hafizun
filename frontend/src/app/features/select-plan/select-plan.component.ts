import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { ActivePlanService } from '@core/services/active-plan.service';
import { PlanService } from '@features/plans/services/plan.service';
import { AuthService } from '@core/services/auth.service';
import { UserProfileService } from '@core/services/user-profile.service';
import { PlanSummary, PLAN_STATUS_LABELS, PlanStatus } from '@features/plans/models/plan.models';
import { ToastService } from '@core/services/toast.service';

const PAGE_SIZE = 9;

/** One-time post-login gate — fullscreen, no dashboard chrome. */
@Component({
  selector: 'app-select-plan',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './select-plan.component.html',
  styleUrl: './select-plan.component.css',
})
export class SelectPlanComponent implements OnInit {
  private readonly activePlan = inject(ActivePlanService);
  private readonly planService = inject(PlanService);
  private readonly auth = inject(AuthService);
  private readonly profile = inject(UserProfileService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly loading = signal(true);
  readonly pageLoading = signal(false);
  readonly selectingId = signal<string | null>(null);
  readonly plans = signal<PlanSummary[]>([]);
  readonly page = signal(1);
  readonly pageSize = signal(PAGE_SIZE);
  readonly totalCount = signal(0);
  readonly totalPages = signal(0);
  readonly statusLabels = PLAN_STATUS_LABELS;

  readonly showPagination = computed(() => !this.loading() && this.totalPages() >= 1);

  readonly firstName = computed(() => {
    const name =
      this.profile.userProfile().fullName ||
      this.auth.currentUser()?.fullName ||
      '';
    const part = name.trim().split(/\s+/)[0];
    return part || 'حافظ';
  });

  ngOnInit(): void {
    this.profile.fetchProfile();
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);

    if (this.activePlan.hasPickedThisLogin()) {
      const state = await this.activePlan.resolveContext();
      // Only leave the gate when the plan is actually hydrated in memory.
      // A stale sessionStorage pick alone must NOT bounce back to /today
      // (that caused an infinite today ↔ select-plan navigation loop).
      if (state === 'ok' && this.activePlan.currentPlanId()) {
        await this.router.navigateByUrl('/app/today', { replaceUrl: true });
        return;
      }
    }

    const state = await this.activePlan.resolveContext(true);
    if (state === 'no-plans') {
      await this.router.navigateByUrl('/app/no-plans', { replaceUrl: true });
      return;
    }
    if (state === 'ok' && this.activePlan.currentPlanId()) {
      await this.router.navigateByUrl('/app/today', { replaceUrl: true });
      return;
    }

    this.fetchPage(1, true);
  }

  private fetchPage(page: number, isInitial = false): void {
    const safePage = Math.max(1, page);
    if (isInitial) {
      this.loading.set(true);
    } else {
      this.pageLoading.set(true);
    }

    this.planService.getPlans(safePage, this.pageSize()).subscribe({
      next: (res) => {
        const ok = res?.success ?? res?.isSuccess;
        const data = res?.data;
        if (!ok || !data) {
          this.plans.set([]);
          this.loading.set(false);
          this.pageLoading.set(false);
          this.toast.error('تعذر جلب الخطط.');
          return;
        }

        const items = Array.isArray(data) ? data : data.items || [];
        const totalCount = Array.isArray(data) ? items.length : data.totalCount ?? items.length;
        const pageSize = Array.isArray(data) ? this.pageSize() : data.pageSize || PAGE_SIZE;
        const currentPage = Array.isArray(data) ? safePage : data.page || safePage;
        const totalPages = Math.max(
          1,
          Array.isArray(data)
            ? 1
            : data.totalPages || Math.ceil(totalCount / pageSize) || 1,
        );

        this.plans.set(items);
        this.page.set(currentPage);
        this.pageSize.set(pageSize);
        this.totalCount.set(totalCount);
        this.totalPages.set(totalPages);
        this.loading.set(false);
        this.pageLoading.set(false);

        if (!totalCount) {
          void this.router.navigateByUrl('/app/no-plans', { replaceUrl: true });
          return;
        }

        // If API clamped page past the end, jump back to last page
        if (currentPage > totalPages && totalPages > 0) {
          this.fetchPage(totalPages);
        }
      },
      error: () => {
        this.loading.set(false);
        this.pageLoading.set(false);
        this.toast.error('تعذر جلب الخطط.');
      },
    });
  }

  goToPage(page: number): void {
    if (this.pageLoading() || this.selectingId()) return;
    if (page < 1 || page > this.totalPages() || page === this.page()) return;
    this.fetchPage(page);
  }

  prevPage(): void {
    this.goToPage(this.page() - 1);
  }

  nextPage(): void {
    this.goToPage(this.page() + 1);
  }

  paginationPages(): (number | '…')[] {
    const total = this.totalPages();
    const current = this.page();
    if (total <= 5) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }

    const pages: (number | '…')[] = [1];
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);

    if (start > 2) pages.push('…');
    for (let i = start; i <= end; i++) pages.push(i);
    if (end < total - 1) pages.push('…');
    pages.push(total);
    return pages;
  }

  toArabicDigits(value: number): string {
    return String(value).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }

  statusLabel(status: PlanStatus): string {
    return this.statusLabels[status] ?? '';
  }

  /** Alternate dark / gold tile surfaces like the reference. */
  tileTone(index: number): 'dark' | 'gold' {
    return index % 2 === 0 ? 'dark' : 'gold';
  }

  planSubtitle(plan: PlanSummary): string {
    const done = plan.completedMemorizationSessionCount ?? 0;
    const total = plan.memorizationSessionCount ?? 0;
    if (total > 0) {
      return `${done} من ${total} جلسة مكتملة`;
    }
    if (plan.memorizedPagesCount) {
      return `${plan.memorizedPagesCount} صفحة في المسار`;
    }
    return 'حفظ ومراجعة مستمرة';
  }

  openTasksHint(plan: PlanSummary): string | null {
    const open =
      (plan.reviewTaskCount ?? 0) - (plan.completedReviewTaskCount ?? 0);
    if (open > 0) return `${open} مهام متبقية`;
    return null;
  }

  async choose(plan: PlanSummary): Promise<void> {
    if (this.selectingId()) return;
    this.selectingId.set(plan.planId);
    const ok = await this.activePlan.selectPlan(plan.planId, plan.planName);
    this.selectingId.set(null);
    if (!ok) {
      this.toast.error('تعذر تعيين الخطة. حاول مرة أخرى.');
      return;
    }
    this.toast.success(`تم اختيار خطة «${plan.planName}» لهذه الجلسة`);
    await this.router.navigateByUrl('/app/today', { replaceUrl: true });
  }
}
