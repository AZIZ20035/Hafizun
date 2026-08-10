import { Injectable, inject, signal, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '@core/http/api.service';
import { ApiResponse } from '@shared/models/api-response.model';
import { PlanService } from '@features/plans/services/plan.service';
import { PlanSummary } from '@features/plans/models/plan.models';

export type PlanContextState = 'ok' | 'select' | 'no-plans';

const SESSION_PICK_KEY = 'hafizun_plan_picked_this_login';

/**
 * Plan chosen once per login session. After logout/login the user picks again.
 * Not a permanent navigable feature — only a post-login gate.
 */
@Injectable({ providedIn: 'root' })
export class ActivePlanService {
  private readonly api = inject(ApiService);
  private readonly planService = inject(PlanService);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly planId = signal<string | null>(null);
  private readonly planName = signal<string | null>(null);

  /** Dedupe concurrent resolveContext calls (parent + child guards). */
  private resolveInFlight: Promise<PlanContextState> | null = null;

  readonly currentPlanId = this.planId.asReadonly();
  readonly currentPlanName = this.planName.asReadonly();

  /** Call when starting a fresh login so the picker shows again. */
  beginLoginGate(): void {
    this.planId.set(null);
    this.planName.set(null);
    this.clearSessionPick();
  }

  clear(): void {
    this.planId.set(null);
    this.planName.set(null);
    this.clearSessionPick();
  }

  hasPickedThisLogin(): boolean {
    return !!this.readSessionPick();
  }

  /**
   * Gate for this login session only.
   * Server CurrentPlanId is updated on select, but does not skip the picker across logins.
   *
   * Important: a sessionStorage pick alone is NOT enough — always hydrate `planId`
   * into memory, otherwise Today ↔ Select-Plan can navigate in an infinite loop.
   */
  async resolveContext(force = false): Promise<PlanContextState> {
    if (!force && this.resolveInFlight) {
      return this.resolveInFlight;
    }

    const run = this.doResolveContext(force).finally(() => {
      if (this.resolveInFlight === run) {
        this.resolveInFlight = null;
      }
    });

    if (!force) {
      this.resolveInFlight = run;
    }
    return run;
  }

  private async doResolveContext(force: boolean): Promise<PlanContextState> {
    // Already hydrated in this JS session
    if (!force && this.planId()) {
      return 'ok';
    }

    // Restore in-memory plan from sessionStorage (same tab after reload / idle remount)
    const sessionPlanId = this.readSessionPick();
    if (sessionPlanId && !force) {
      const matched = await this.fetchPlanById(sessionPlanId);
      if (matched) {
        this.planId.set(matched.planId);
        this.planName.set(matched.planName);
        return 'ok';
      }
      this.clearSessionPick();
    }

    if (!force && this.planId()) {
      return 'ok';
    }

    const hasPlans = await this.hasAnyPlans();
    if (!hasPlans) {
      this.planId.set(null);
      this.planName.set(null);
      this.clearSessionPick();
      return 'no-plans';
    }

    // Always ask after login when the user has plans (even if only one)
    this.planId.set(null);
    this.planName.set(null);
    return 'select';
  }

  async selectPlan(planId: string, planName?: string): Promise<boolean> {
    try {
      const res = await firstValueFrom(
        this.api.put<ApiResponse<{ currentPlanId: string }>>('profile/current-plan', {
          planId,
        }),
      );
      const ok = res?.success ?? res?.isSuccess;
      if (!ok) return false;
      this.planId.set(planId);
      this.planName.set(planName ?? this.planName());
      this.writeSessionPick(planId);
      return true;
    } catch {
      return false;
    }
  }

  private readSessionPick(): string | null {
    if (!this.isBrowser()) return null;
    try {
      return sessionStorage.getItem(SESSION_PICK_KEY);
    } catch {
      return null;
    }
  }

  private writeSessionPick(planId: string): void {
    if (!this.isBrowser()) return;
    try {
      sessionStorage.setItem(SESSION_PICK_KEY, planId);
    } catch {
      /* ignore */
    }
  }

  private clearSessionPick(): void {
    if (!this.isBrowser()) return;
    try {
      sessionStorage.removeItem(SESSION_PICK_KEY);
    } catch {
      /* ignore */
    }
  }

  private isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  private async hasAnyPlans(): Promise<boolean> {
    try {
      const res = await firstValueFrom(this.planService.getPlans(1, 1));
      const ok = res?.success ?? res?.isSuccess;
      const data = res?.data;
      if (!ok || !data) return false;
      if (Array.isArray(data)) return data.length > 0;
      return (data.totalCount ?? data.items?.length ?? 0) > 0;
    } catch {
      return false;
    }
  }

  private async fetchPlanById(planId: string): Promise<PlanSummary | null> {
    try {
      const res = await firstValueFrom(this.planService.getPlanById(planId));
      const ok = res?.success ?? res?.isSuccess;
      const data = res?.data;
      if (!ok || !data?.planId) return null;
      return {
        planId: data.planId,
        planName: data.planName,
        status: data.status,
        startDate: data.createdAt || '',
        memorizationSessionDays: data.memorizationSessionDays ?? [],
        memorizedPagesCount: data.memorizationPageNumbers?.length ?? 0,
        memorizationSessionCount: data.memorizationSessions?.length ?? 0,
        completedMemorizationSessionCount:
          data.memorizationSessions?.filter((s) => s.status === 2).length ?? 0,
        reviewTaskCount: data.reviewTasks?.length ?? 0,
        completedReviewTaskCount:
          data.reviewTasks?.filter((t) => t.status === 2).length ?? 0,
        remainingWeeks: 0,
      };
    } catch {
      return null;
    }
  }
}
