import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';

@Component({
  selector: 'app-weekly-rhythm',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './weekly-rhythm.component.html',
  styleUrl: './weekly-rhythm.component.css'
})
export class WeeklyRhythmComponent {
  readonly stateService = inject(PlanWizardStateService);
  readonly router = inject(Router);

  getDayIndexArabic(num: number): string {
    const arabicIndices = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع'];
    return arabicIndices[num - 1] || '';
  }

  // Getter for available weekdays
  get days() {
    return this.stateService.availableDays;
  }

  // Getter for selected days from the shared state
  get selectedDays(): string[] {
    return this.stateService.draft().practiceDays;
  }

  // Check if a specific day is selected
  isDaySelected(dayValue: string): boolean {
    return this.selectedDays.includes(dayValue);
  }

  // Toggle a day selection
  toggleDay(dayValue: string) {
    const current = [...this.selectedDays];
    const index = current.indexOf(dayValue);

    if (index > -1) {
      current.splice(index, 1);
    } else {
      current.push(dayValue);
    }

    this.stateService.updatePracticeDays(current);
  }

  // Navigate back to Goal step
  goBack() {
    this.router.navigate(this.stateService.getWizardRoute('goal'));
  }

  // Navigate forward to Session Pace step
  goNext() {
    if (this.stateService.isRhythmValid()) {
      this.router.navigate(this.stateService.getWizardRoute('pace'));
    }
  }
}
