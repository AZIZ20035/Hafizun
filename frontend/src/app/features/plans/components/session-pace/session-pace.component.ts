import { Component, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';
import { PlanService } from '../../services/plan.service';
import { ToastService } from '@core/services/toast.service';
import { ActivePlanService } from '@core/services/active-plan.service';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';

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
  readonly planService = inject(PlanService);
  readonly toast = inject(ToastService);
  readonly activePlan = inject(ActivePlanService);

  generationStatus = signal<'idle' | 'generating' | 'success'>('idle');
  createdPlanId = signal<string | null>(null);
  createdSessionCount = signal<number>(0);
  createdReviewTaskCount = signal<number>(0);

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
    this.router.navigate(this.stateService.getWizardRoute('rhythm'));
  }

  // Navigate forward or submit
  goNext() {
    if (this.stateService.isPaceValid()) {
      if (this.stateService.draft().goal === 'complete-quran') {
        this.onSubmit();
      } else {
        this.router.navigate(this.stateService.getWizardRoute('previous-memorization'));
      }
    }
  }

  // Submit plan directly from this step (for Full Quran)
  onSubmit() {
    const request = this.stateService.generatePlanRequest();

    if (!request.planName || request.planName.trim() === '') {
      this.toast.error('اسم الخطة مطلوب.');
      return;
    }
    if (request.memorizationSessionDays.length === 0) {
      this.toast.error('يجب اختيار أيام الحفظ والمراجعة.');
      return;
    }

    this.generationStatus.set('generating');

    const isEdit = this.stateService.mode() === 'edit';
    const editId = this.stateService.editingPlanId();

    if (isEdit && editId) {
      this.planService.editPlan(editId, request).subscribe({
        next: (res) => {
          const isSuccess = res.isSuccess ?? res.success;
          if (res && isSuccess === false) {
            this.generationStatus.set('idle');
            this.toast.error(res.message || 'حدث خطأ أثناء تحديث الخطة');
            return;
          }
          const sessionCount = res.data.memorizationSessions?.length || 0;
          const reviewTaskCount = res.data.reviewTasks?.length || 0;
          this.createdPlanId.set(res.data.planId);
          this.createdSessionCount.set(sessionCount);
          this.createdReviewTaskCount.set(reviewTaskCount);
          this.toast.success(res.message || 'تم تحديث الخطة بنجاح');
          this.generationStatus.set('success');
        },
        error: (err: HttpErrorResponse) => {
          this.generationStatus.set('idle');
          const msg = err.error?.message || err.error?.title || 'تعذر تحديث الخطة، يرجى المحاولة لاحقاً';
          this.toast.error(msg);
        }
      });
    } else {
      this.planService.createPlan(request).subscribe({
        next: (res) => {
          const isSuccess = res.isSuccess ?? res.success;
          if (res && isSuccess === false) {
            this.generationStatus.set('idle');
            this.toast.error(res.message || 'حدث خطأ أثناء إنشاء الخطة');
            return;
          }
          this.createdPlanId.set(res.data.planId);
          this.createdSessionCount.set(res.data.sessionCount);
          this.createdReviewTaskCount.set(res.data.reviewTaskCount);
          void this.activePlan.selectPlan(res.data.planId);
          this.toast.success(res.message || 'تم إنشاء الخطة بنجاح');
          this.generationStatus.set('success');
        },
        error: (err: HttpErrorResponse) => {
          this.generationStatus.set('idle');
          const msg = err.error?.message || err.error?.title || 'تعذر إنشاء الخطة، يرجى المحاولة لاحقاً';
          this.toast.error(msg);
        }
      });
    }
  }

  exitWizard() {
    const isEdit = this.stateService.mode() === 'edit';
    const planId = this.createdPlanId() || this.stateService.editingPlanId();
    this.stateService.resetWizard();
    if (isEdit && planId) {
      this.router.navigate(['/app/plans', planId]);
    } else if (planId) {
      this.router.navigate(['/app/today']);
    } else {
      this.router.navigate(['/app/plans']);
    }
  }
}
