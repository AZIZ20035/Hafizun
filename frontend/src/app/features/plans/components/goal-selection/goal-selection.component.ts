import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';
import { PlanGoal } from '../../models/plan-wizard.models';

@Component({
  selector: 'app-goal-selection',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './goal-selection.component.html',
  styleUrl: './goal-selection.component.css'
})
export class GoalSelectionComponent {
  readonly stateService = inject(PlanWizardStateService);
  readonly router = inject(Router);

  // Selected goal getter from shared signal state
  get selectedGoal() {
    return this.stateService.draft().goal;
  }

  // Plan name change handler
  onPlanNameChange(event: Event) {
    const input = event.target as HTMLInputElement;
    this.stateService.updatePlanName(input.value);
  }

  // Set selected goal
  selectGoal(goal: PlanGoal) {
    if (this.selectedGoal === goal) {
      if (goal === 'custom') {
        this.stateService.customGoalOverlayOpen.set(true);
      } else {
        this.stateService.updateGoal(null);
      }
    } else {
      this.stateService.updateGoal(goal);
      if (goal === 'custom') {
        this.stateService.customGoalOverlayOpen.set(true);
      }
    }
  }

  // Action to navigate to the next step
  goNext() {
    if (this.stateService.isGoalValid()) {
      if (this.selectedGoal === 'review-only') {
        this.router.navigate(this.stateService.getWizardRoute('previous-memorization'));
      } else {
        this.router.navigate(this.stateService.getWizardRoute('rhythm'));
      }
    }
  }
}
