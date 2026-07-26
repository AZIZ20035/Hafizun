import { Injectable, computed, inject, signal, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  OnboardingStorageState,
  PLAN_WIZARD_TOUR_STEPS,
  TOUR_STEPS,
  TourKind,
  TourStep,
} from '../models/onboarding.models';

/**
 * Coachmark tours (dashboard + plan wizard) + completion persistence.
 * localStorage now; syncFromApi / persistToApi are hooks for a future backend flag.
 */
@Injectable({ providedIn: 'root' })
export class OnboardingService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly KEY_PREFIX = 'hafizun_onboarding_';
  private readonly PLAN_KEY_PREFIX = 'hafizun_plan_wizard_tour_';

  /**
   * Set to `true` before release so skip/finish are remembered in localStorage.
   * Keep `false` while developing so the tour can be retested every visit.
   */
  private readonly persistCompletion = false;

  private readonly active = signal(false);
  private readonly stepIndex = signal(0);
  private readonly kind = signal<TourKind>('dashboard');
  private readonly steps = signal<TourStep[]>(TOUR_STEPS);

  /** Set before navigating so the host layout can start the overlay after paint. */
  private pendingStart: TourKind | null = null;

  readonly isTourActive = this.active.asReadonly();
  readonly currentStepIndex = this.stepIndex.asReadonly();
  readonly tourKind = this.kind.asReadonly();

  readonly currentStep = computed<TourStep | null>(() => {
    if (!this.active()) return null;
    return this.steps()[this.stepIndex()] ?? null;
  });

  readonly allSteps = computed(() => this.steps());

  isCompleted(userId: string, tourKind: TourKind = 'dashboard'): boolean {
    if (!this.persistCompletion) return false;
    if (!userId || !this.isBrowser()) return true;
    return this.readState(userId, tourKind)?.completed === true;
  }

  markCompleted(userId: string, tourKind: TourKind = this.kind()): void {
    if (!this.persistCompletion) return;
    if (!userId || !this.isBrowser()) return;
    const state: OnboardingStorageState = {
      completed: true,
      completedAt: new Date().toISOString(),
      version: 1,
    };
    try {
      localStorage.setItem(this.storageKey(userId, tourKind), JSON.stringify(state));
    } catch {
      /* ignore */
    }
    void this.persistToApi(userId, state);
  }

  shouldAutoShow(userId: string | null | undefined, tourKind: TourKind = 'dashboard'): boolean {
    if (!this.persistCompletion) return !!userId;
    if (!userId) return false;
    return !this.isCompleted(userId, tourKind);
  }

  /** Queue a tour to start after the host layout paints. */
  requestTour(tourKind: TourKind = 'dashboard'): void {
    this.pendingStart = tourKind;
  }

  /** One-shot consume for dashboard/plan hosts. */
  consumePendingTour(expected?: TourKind): boolean {
    if (!this.pendingStart) return false;
    if (expected && this.pendingStart !== expected) return false;
    this.pendingStart = null;
    return true;
  }

  peekPendingTour(): TourKind | null {
    return this.pendingStart;
  }

  startTour(tourKind: TourKind = 'dashboard'): void {
    if (!this.isBrowser()) return;
    this.kind.set(tourKind);
    this.steps.set(tourKind === 'plan-wizard' ? PLAN_WIZARD_TOUR_STEPS : TOUR_STEPS);
    this.stepIndex.set(0);
    this.active.set(true);
    document.body.classList.add('tour-active');
    if (tourKind === 'plan-wizard') {
      document.body.classList.add('tour-active--plan-wizard');
    } else {
      document.body.classList.remove('tour-active--plan-wizard');
    }
  }

  /** Steps that can currently be shown (DOM-aware). */
  getAvailableSteps(): TourStep[] {
    return this.steps().filter((s) => this.isStepAvailable(s));
  }

  getVisibleProgress(): { current: number; total: number } {
    const available = this.getAvailableSteps();
    const id = this.currentStep()?.id;
    const idx = available.findIndex((s) => s.id === id);
    return {
      current: Math.max(1, idx + 1),
      total: Math.max(1, available.length),
    };
  }

  canGoBack(): boolean {
    if (!this.active()) return false;
    const list = this.steps();
    let prev = this.stepIndex() - 1;
    while (prev >= 0 && !this.isStepAvailable(list[prev]!)) {
      prev--;
    }
    return prev >= 0;
  }

  next(): void {
    if (!this.active()) return;
    const list = this.steps();
    let next = this.stepIndex() + 1;
    while (next < list.length && !this.isStepAvailable(list[next]!)) {
      next++;
    }
    if (next >= list.length) {
      const doneIdx = list.findIndex((s) => s.isFinal);
      if (doneIdx >= 0 && doneIdx !== this.stepIndex()) {
        this.stepIndex.set(doneIdx);
      }
      return;
    }
    this.stepIndex.set(next);
  }

  back(): void {
    if (!this.active()) return;
    const list = this.steps();
    let prev = this.stepIndex() - 1;
    while (prev >= 0 && !this.isStepAvailable(list[prev]!)) {
      prev--;
    }
    if (prev < 0) return;
    this.stepIndex.set(prev);
  }

  skip(): void {
    this.stopTour();
  }

  finish(): void {
    this.stopTour();
  }

  stopTour(): void {
    this.active.set(false);
    this.stepIndex.set(0);
    if (this.isBrowser()) {
      document.body.classList.remove('tour-active');
      document.body.classList.remove('tour-active--plan-wizard');
    }
  }

  isStepAvailable(step: TourStep): boolean {
    if (!step.selectors?.length) return true;
    return !!this.findVisibleTarget(step.selectors);
  }

  findVisibleTarget(selectors: string[]): HTMLElement | null {
    if (!this.isBrowser()) return null;
    for (const sel of selectors) {
      const nodes = document.querySelectorAll<HTMLElement>(sel);
      for (const el of Array.from(nodes)) {
        if (this.isElementVisible(el)) return el;
      }
    }
    return null;
  }

  async syncFromApi(_userId: string): Promise<void> {
    // TODO: GET profile/onboarding flag
  }

  async persistToApi(_userId: string, _state: OnboardingStorageState): Promise<void> {
    // TODO: PATCH onboarding completed flag
  }

  private isElementVisible(el: HTMLElement): boolean {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    if (!el.getClientRects().length) return false;

    let parent: HTMLElement | null = el.parentElement;
    while (parent) {
      const ps = window.getComputedStyle(parent);
      if (ps.display === 'none' || ps.visibility === 'hidden') return false;
      parent = parent.parentElement;
    }
    return true;
  }

  private storageKey(userId: string, tourKind: TourKind): string {
    const prefix = tourKind === 'plan-wizard' ? this.PLAN_KEY_PREFIX : this.KEY_PREFIX;
    return `${prefix}${userId}`;
  }

  private readState(userId: string, tourKind: TourKind): OnboardingStorageState | null {
    try {
      const raw = localStorage.getItem(this.storageKey(userId, tourKind));
      if (!raw) return null;
      return JSON.parse(raw) as OnboardingStorageState;
    } catch {
      return null;
    }
  }

  private isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }
}
