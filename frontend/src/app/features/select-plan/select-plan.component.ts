import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { ActivePlanService } from '@core/services/active-plan.service';
import { PlanService } from '@features/plans/services/plan.service';
import { AuthService } from '@core/services/auth.service';
import { UserProfileService } from '@core/services/user-profile.service';
import { PlanSummary, PLAN_STATUS_LABELS, PlanStatus } from '@features/plans/models/plan.models';
import { ToastService } from '@core/services/toast.service';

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
  readonly selectingId = signal<string | null>(null);
  readonly plans = signal<PlanSummary[]>([]);
  readonly statusLabels = PLAN_STATUS_LABELS;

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
      await this.activePlan.resolveContext();
      await this.router.navigateByUrl('/app/today', { replaceUrl: true });
      return;
    }

    const state = await this.activePlan.resolveContext(true);
    if (state === 'no-plans') {
      await this.router.navigateByUrl('/app/no-plans', { replaceUrl: true });
      return;
    }
    if (state === 'ok') {
      await this.router.navigateByUrl('/app/today', { replaceUrl: true });
      return;
    }

    this.planService.getPlans().subscribe({
      next: (res) => {
        const ok = res?.success ?? res?.isSuccess;
        const data = res?.data;
        let list: PlanSummary[] = [];
        if (ok && data) {
          list = Array.isArray(data) ? data : data.items || [];
        }
        this.plans.set(list);
        this.loading.set(false);
        if (!list.length) {
          void this.router.navigateByUrl('/app/no-plans', { replaceUrl: true });
        }
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('تعذر جلب الخطط.');
      },
    });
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
