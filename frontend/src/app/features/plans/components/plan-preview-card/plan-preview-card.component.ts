import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';
import { PLAN_GOAL_LABELS } from '../../models/plan-wizard.models';
import {
  computePlanEstimate,
  formatDaysPerWeekLabel,
  formatPagesLabel,
} from '../../utils/plan-estimate.util';

@Component({
  selector: 'app-plan-preview-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './plan-preview-card.component.html',
  styleUrl: './plan-preview-card.component.css',
})
export class PlanPreviewCardComponent {
  private readonly state = inject(PlanWizardStateService);

  readonly draft = this.state.draft;

  readonly planName = computed(() => {
    const name = this.draft().planName?.trim();
    return name || null;
  });

  readonly goalLabel = computed(() => {
    const goal = this.draft().goal;
    return goal ? PLAN_GOAL_LABELS[goal] : null;
  });

  readonly daysLabel = computed(() => {
    const count = this.draft().practiceDays.length;
    if (count <= 0) return null;
    return formatDaysPerWeekLabel(count);
  });

  readonly daysDetail = computed(() => this.state.formattedPracticeDays() || null);

  readonly paceLabel = computed(() => {
    const d = this.draft();
    if (d.goal === 'review-only') return 'مراجعة فقط';
    const label = formatPagesLabel(d.pagesPerSession, d.customPagesValue);
    return label || null;
  });

  readonly estimate = computed(() => {
    const d = this.draft();
    return computePlanEstimate({
      goal: d.goal,
      practiceDaysCount: d.practiceDays.length,
      pagesPerSession: d.pagesPerSession,
      customPagesValue: d.customPagesValue,
      customGoalSelections: d.customGoalSelections,
      juzList: this.state.juzList(),
      surahList: this.state.surahList(),
    });
  });

  readonly highlightLine = computed(() => {
    const est = this.estimate();
    if (est) {
      return `${est.summaryLine} · ${est.durationText}`;
    }

    const parts: string[] = [];
    const days = this.daysLabel();
    const pace = this.paceLabel();
    if (days) parts.push(days);
    if (pace && this.draft().goal !== 'review-only') parts.push(pace);
    return parts.length ? parts.join(' · ') : null;
  });

  readonly helperText = computed(() => {
    const d = this.draft();

    if (d.goal === 'custom' && (!d.customGoalSelections || d.customGoalSelections.length === 0)) {
      return 'حدّد سور أو أجزاء الهدف المخصص لإكمال المعاينة';
    }

    if (d.pagesPerSession === 0) {
      const val = d.customPagesValue;
      if (val === null || val === undefined) {
        return 'أدخل عدد الأوجه في الجلسة';
      }
      if (val < 1 || val > 20) {
        return 'عدد الأوجه يجب أن يكون بين ١ و ٢٠';
      }
    }

    return null;
  });

  readonly totalSlots = computed(() => (this.draft().goal === 'review-only' ? 2 : 5));

  readonly filledCount = computed(() => {
    let n = 0;
    if (this.planName()) n++;
    if (this.goalLabel()) n++;
    if (this.draft().goal === 'review-only') return n;
    if (this.daysLabel()) n++;
    if (this.paceLabel()) n++;
    if (this.estimate()) n++;
    return n;
  });
}
