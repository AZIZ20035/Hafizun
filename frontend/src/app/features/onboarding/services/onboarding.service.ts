import { Injectable, computed, inject, signal, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  OnboardingStorageState,
  TOUR_STEPS,
  TourStep,
} from '../models/onboarding.models';

/**
 * First-login coachmark tour + completion persistence.
 * localStorage now; syncFromApi / persistToApi are hooks for a future backend flag.
 */
@Injectable({ providedIn: 'root' })
export class OnboardingService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly KEY_PREFIX = 'hafizun_onboarding_';

  /**
   * Set to `true` before release so skip/finish are remembered in localStorage.
   * Keep `false` while developing so the tour can be retested every login.
   */
  private readonly persistCompletion = false;

  private readonly active = signal(false);
  private readonly stepIndex = signal(0);
  /** Set before navigating to /app/today so the dashboard can start the overlay. */
  private pendingStart = false;

  readonly isTourActive = this.active.asReadonly();
  readonly currentStepIndex = this.stepIndex.asReadonly();

  readonly currentStep = computed<TourStep | null>(() => {
    if (!this.active()) return null;
    return TOUR_STEPS[this.stepIndex()] ?? null;
  });

  readonly allSteps = TOUR_STEPS;

  isCompleted(userId: string): boolean {
    if (!this.persistCompletion) return false;
    if (!userId || !this.isBrowser()) return true;
    return this.readState(userId)?.completed === true;
  }

  markCompleted(userId: string): void {
    if (!this.persistCompletion) return;
    if (!userId || !this.isBrowser()) return;
    const state: OnboardingStorageState = {
      completed: true,
      completedAt: new Date().toISOString(),
      version: 1,
    };
    try {
      localStorage.setItem(this.storageKey(userId), JSON.stringify(state));
    } catch {
      /* ignore */
    }
    void this.persistToApi(userId, state);
  }

  shouldAutoShow(userId: string | null | undefined): boolean {
    if (!this.persistCompletion) return !!userId;
    if (!userId) return false;
    return !this.isCompleted(userId);
  }

  requestTour(): void {
    this.pendingStart = true;
  }

  consumePendingTour(): boolean {
    if (!this.pendingStart) return false;
    this.pendingStart = false;
    return true;
  }

  startTour(): void {
    if (!this.isBrowser()) return;
    this.stepIndex.set(0);
    this.active.set(true);
    document.body.classList.add('tour-active');
  }

  /** Steps that can currently be shown (DOM-aware). */
  getAvailableSteps(): TourStep[] {
    return TOUR_STEPS.filter((s) => this.isStepAvailable(s));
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
    let prev = this.stepIndex() - 1;
    while (prev >= 0 && !this.isStepAvailable(TOUR_STEPS[prev]!)) {
      prev--;
    }
    return prev >= 0;
  }

  next(): void {
    if (!this.active()) return;
    let next = this.stepIndex() + 1;
    while (next < TOUR_STEPS.length && !this.isStepAvailable(TOUR_STEPS[next]!)) {
      next++;
    }
    if (next >= TOUR_STEPS.length) {
      const doneIdx = TOUR_STEPS.findIndex((s) => s.isFinal);
      if (doneIdx >= 0 && doneIdx !== this.stepIndex()) {
        this.stepIndex.set(doneIdx);
      }
      return;
    }
    this.stepIndex.set(next);
  }

  back(): void {
    if (!this.active()) return;
    let prev = this.stepIndex() - 1;
    while (prev >= 0 && !this.isStepAvailable(TOUR_STEPS[prev]!)) {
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

    // Parent chain display:none (sidebar hidden on mobile)
    let parent: HTMLElement | null = el.parentElement;
    while (parent) {
      const ps = window.getComputedStyle(parent);
      if (ps.display === 'none' || ps.visibility === 'hidden') return false;
      parent = parent.parentElement;
    }
    return true;
  }

  private storageKey(userId: string): string {
    return `${this.KEY_PREFIX}${userId}`;
  }

  private readState(userId: string): OnboardingStorageState | null {
    try {
      const raw = localStorage.getItem(this.storageKey(userId));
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
