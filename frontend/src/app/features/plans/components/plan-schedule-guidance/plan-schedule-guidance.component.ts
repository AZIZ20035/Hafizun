import { Component, inject, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, NavigationEnd } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs/operators';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';
import { PlanGoal, QuranSelectionItem } from '../../models/plan-wizard.models';

interface ScheduleGuidanceData {
  goal: PlanGoal;
  totalTargetPages: number;
  pagesPerSession: number;
  selectedDaysCount: number;
  totalSessions: number;
  estimatedWeeks: number;
  inputKey: string;
  sessionsText: string;
  weeksText: string;
}

@Component({
  selector: 'app-plan-schedule-guidance',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './plan-schedule-guidance.component.html',
  styleUrl: './plan-schedule-guidance.component.css'
})
export class PlanScheduleGuidanceComponent {
  readonly stateService = inject(PlanWizardStateService);
  readonly router = inject(Router);

  // Key for dismissed state (in-memory, reset on selection change)
  private readonly dismissedKey = signal<string | null>(null);

  // Track active route
  private readonly routerEvents = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url)
    ),
    { initialValue: this.router.url }
  );

  readonly currentStep = computed(() => {
    const url = this.routerEvents();
    if (url.includes('/pace')) return 'pace';
    if (url.includes('/rhythm')) return 'rhythm';
    return 'other';
  });

  readonly guidance = computed<ScheduleGuidanceData | null>(() => {
    // 1. Strict Visibility Rule: Must be Step 2 (rhythm) or Step 3 (pace)
    const step = this.currentStep();
    if (step !== 'rhythm' && step !== 'pace') {
      return null;
    }

    const draft = this.stateService.draft();

    // 2. Strict Visibility Rule: Goal must be a memorization goal (not review-only or null)
    const goal = draft.goal;
    if (!goal || goal === 'review-only') {
      return null;
    }

    // 3. Strict Visibility Rule: At least one memorization day selected
    const selectedDaysCount = draft.practiceDays.length;
    if (selectedDaysCount <= 0) {
      return null;
    }

    // 4. Strict Visibility Rule: Valid pages-per-session value selected
    if (!this.stateService.isPaceValid()) {
      return null;
    }

    let pagesPerSession = draft.pagesPerSession;
    if (pagesPerSession === 0) {
      pagesPerSession = draft.customPagesValue ?? null;
    }
    if (pagesPerSession === null || pagesPerSession <= 0 || pagesPerSession > 20) {
      return null;
    }

    // 5. Strict Visibility Rule: Resolvable total target page count
    const totalTargetPages = this.resolveTotalTargetPages(goal, draft.customGoalSelections);
    if (totalTargetPages === null || totalTargetPages <= 0) {
      return null;
    }

    // Calculation formulas
    const totalSessions = Math.ceil(totalTargetPages / pagesPerSession);
    const estimatedWeeks = Math.ceil(totalSessions / selectedDaysCount);

    const inputKey = `${goal}|${draft.practiceDays.slice().sort().join(',')}|${pagesPerSession}|${totalTargetPages}`;

    // Dismiss check
    if (this.dismissedKey() === inputKey) {
      return null;
    }

    return {
      goal,
      totalTargetPages,
      pagesPerSession,
      selectedDaysCount,
      totalSessions,
      estimatedWeeks,
      inputKey,
      sessionsText: this.formatArabicSessions(totalSessions),
      weeksText: this.formatArabicWeeks(estimatedWeeks)
    };
  });

  dismiss(event: MouseEvent) {
    event.stopPropagation();
    const current = this.guidance();
    if (current) {
      this.dismissedKey.set(current.inputKey);
    }
  }

  private resolveTotalTargetPages(goal: PlanGoal, customSelections: QuranSelectionItem[]): number | null {
    if (goal === 'complete-quran') {
      return 604;
    }

    if (goal === 'juz-amma') {
      const juz30 = this.stateService.juzList().find((j) => j.number === 30);
      if (juz30 && juz30.fromPage && juz30.toPage) {
        return juz30.toPage - juz30.fromPage + 1;
      }
      return 23;
    }

    if (goal === 'custom') {
      if (!customSelections || customSelections.length === 0) {
        return null;
      }

      const uniquePages = new Set<number>();

      for (const item of customSelections) {
        if (item.type === 'page-range' && item.fromPage && item.toPage) {
          for (let p = item.fromPage; p <= item.toPage; p++) {
            uniquePages.add(p);
          }
        } else if (item.type === 'surah') {
          const surah = this.stateService.surahList().find((s) => s.number === item.number || s.id === item.id);
          const from = item.fromPage || surah?.fromPage;
          const to = item.toPage || surah?.toPage;
          if (from && to) {
            for (let p = from; p <= to; p++) {
              uniquePages.add(p);
            }
          } else {
            return null;
          }
        } else if (item.type === 'juz') {
          const juz = this.stateService.juzList().find((j) => j.number === item.number || j.id === item.id);
          const from = item.fromPage || juz?.fromPage;
          const to = item.toPage || juz?.toPage;
          if (from && to) {
            for (let p = from; p <= to; p++) {
              uniquePages.add(p);
            }
          } else {
            return null;
          }
        }
      }

      return uniquePages.size > 0 ? uniquePages.size : null;
    }

    return null;
  }

  private formatArabicSessions(count: number): string {
    if (count === 1) return 'جلسة واحدة';
    if (count === 2) return 'جلستين';
    if (count >= 3 && count <= 10) return `${count} جلسات`;
    return `${count} جلسة`;
  }

  private formatArabicWeeks(count: number): string {
    if (count === 1) return 'أسبوع واحد';
    if (count === 2) return 'أسبوعين';
    if (count >= 3 && count <= 10) return `${count} أسابيع`;
    return `${count} أسبوعاً`;
  }
}
