import { Component, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';

@Component({
  selector: 'app-session-pace',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './session-pace.component.html',
  styleUrl: './session-pace.component.css'
})
export class SessionPaceComponent {
  readonly stateService = inject(PlanWizardStateService);
  readonly router = inject(Router);

  // Getter for selected pages count
  get selectedPace(): number | null {
    return this.stateService.draft().pagesPerSession;
  }

  // Getter for custom pages count
  get customPagesValue(): number | null {
    const val = this.stateService.draft().customPagesValue;
    return val !== undefined ? val : null;
  }

  // Check if custom pace option is selected
  get isCustomSelected(): boolean {
    return this.selectedPace === 0;
  }

  // Get validation message in Arabic
  readonly validationError = computed(() => {
    const draft = this.stateService.draft();
    if (draft.pagesPerSession === 0) {
      const val = draft.customPagesValue;
      if (val === null || val === undefined) {
        return 'الرجاء إدخال عدد الصفحات';
      }
      if (isNaN(val) || val < 1) {
        return 'يجب أن يكون عدد الأوجه وجهًا واحدًا على الأقل';
      }
      if (val > 20) {
        return 'الحد الأقصى هو ٢٠ وجهًا في الجلسة للحفاظ على جودة الحفظ';
      }
    }
    return '';
  });

  // Select a preset pace or custom
  selectPace(pages: number) {
    if (this.selectedPace === pages) {
      // Toggle off / deselect
      this.stateService.updatePagesPerSession(null, null);
    } else {
      if (pages === 0) {
        // Custom selected
        this.stateService.updatePagesPerSession(0, this.customPagesValue || 4);
      } else {
        // Preset selected
        this.stateService.updatePagesPerSession(pages, null);
      }
    }
  }

  // Handle custom number input change
  onCustomChange(event: Event) {
    const inputElement = event.target as HTMLInputElement;
    const value = inputElement.value;
    const num = value ? parseInt(value, 10) : null;
    this.stateService.updatePagesPerSession(0, num);
  }

  // Navigate back to Weekly Rhythm step
  goBack() {
    this.router.navigate(['/plans/create/rhythm']);
  }

  // Navigate forward to Previous Memorization step
  goNext() {
    if (this.stateService.isPaceValid()) {
      this.router.navigate(['/plans/create/previous-memorization']);
    }
  }
}
