import { Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';
import { QuranSelectionItem } from '../../models/plan-wizard.models';
import { PageRangeFormComponent } from '../page-range-form/page-range-form.component';
import { SurahSelectorComponent } from '../surah-selector/surah-selector.component';
import { PlanService } from '../../services/plan.service';
import { ToastService } from '@core/services/toast.service';
import { ActivePlanService } from '@core/services/active-plan.service';
import { CreatePlanRequest } from '../../models/plan-wizard.models';
import { HttpErrorResponse } from '@angular/common/http';

@Component({
  selector: 'app-previous-memorization',
  standalone: true,
  imports: [CommonModule, PageRangeFormComponent, SurahSelectorComponent],
  templateUrl: './previous-memorization.component.html',
  styleUrl: './previous-memorization.component.css'
})
export class PreviousMemorizationComponent {
  readonly stateService = inject(PlanWizardStateService);
  readonly router = inject(Router);
  readonly planService = inject(PlanService);
  readonly toast = inject(ToastService);
  readonly activePlan = inject(ActivePlanService);

  createdPlanId = signal<string | null>(null);
  createdSessionCount = signal<number>(0);
  createdReviewTaskCount = signal<number>(0);

  // Active tab state: 'surah' | 'juz' | 'pages'
  activeTab = signal<'surah' | 'juz' | 'pages'>('surah');

  // Plan generation process state: 'idle' | 'generating' | 'success'
  generationStatus = signal<'idle' | 'generating' | 'success'>('idle');

  // Drawer open state
  drawerOpen = signal<boolean>(false);
  private previousActiveElement: HTMLElement | null = null;

  // Juz list from state service
  get juzList() {
    return this.stateService.juzList();
  }

  // Surah list from state service
  get surahList() {
    return this.stateService.surahList();
  }

  // Currently selected items
  readonly selectedItems = computed(() => {
    return this.stateService.draft().previousMemorization;
  });

  // Count of selected items
  readonly selectedCount = computed(() => {
    return this.selectedItems().length;
  });

  // Check if an item is selected
  isItemSelected(itemId: string): boolean {
    return this.selectedItems().some((item) => item.id === itemId);
  }

  // Toggle selection of an item
  toggleItem(item: QuranSelectionItem) {
    this.stateService.togglePreviousMemorization(item);
  }

  // Remove an item by ID
  removeItem(itemId: string) {
    this.stateService.removePreviousMemorization(itemId);
  }

  // Clear all items (إفراغ القائمة)
  clearAll() {
    if (confirm('هل أنت متأكد من رغبتك في إفراغ جميع العناصر المحددة؟')) {
      this.stateService.clearPreviousMemorization();
    }
  }

  // Tab switcher helper
  setTab(tab: 'surah' | 'juz' | 'pages') {
    this.activeTab.set(tab);
  }

  onPageRangeAdded(rangeItem: QuranSelectionItem) {
    this.stateService.addPreviousMemorization(rangeItem);
  }

  // Navigate back to previous step
  goBack() {
    if (this.stateService.draft().goal === 'review-only') {
      this.router.navigate(this.stateService.getWizardRoute('goal'));
    } else {
      this.router.navigate(this.stateService.getWizardRoute('pace'));
    }
  }

  // Drawer controls with accessibility focus trap
  openDrawer() {
    this.previousActiveElement = document.activeElement as HTMLElement;
    this.drawerOpen.set(true);
    setTimeout(() => {
      const closeBtn = document.getElementById('close-drawer-btn');
      closeBtn?.focus();
    }, 50);
  }

  closeDrawer() {
    this.drawerOpen.set(false);
    if (this.previousActiveElement) {
      setTimeout(() => {
        this.previousActiveElement?.focus();
      }, 50);
    }
  }

  onDrawerKeyDown(event: KeyboardEvent) {
    if (!this.drawerOpen()) return;

    if (event.key === 'Escape') {
      this.closeDrawer();
      event.preventDefault();
      return;
    }

    if (event.key === 'Tab') {
      const drawer = document.getElementById('selected-items-drawer');
      if (!drawer) return;

      const focusables = drawer.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (event.shiftKey) {
        if (document.activeElement === first) {
          last.focus();
          event.preventDefault();
        }
      } else {
        if (document.activeElement === last) {
          first.focus();
          event.preventDefault();
        }
      }
    }
  }

  // Final submit handler
  onSubmit() {
    const request = this.stateService.generatePlanRequest();

    // 3. Validation Alignment
    if (!request.planName || request.planName.trim() === '') {
      this.toast.error('اسم الخطة مطلوب.');
      return;
    }
    
    const isReviewOnly = this.stateService.draft().goal === 'review-only';

    if (!isReviewOnly && request.memorizationSessionDays.length === 0) {
      this.toast.error('يجب اختيار أيام الحفظ والمراجعة.');
      return;
    }
    const hasMemorization = request.memorizationSurahIds.length > 0 || 
                            request.memorizationJuzNumbers.length > 0 || 
                            request.memorizationPageRanges.length > 0;
    
    // Only strictly validate if it's not review-only (backend might complain anyway, but let's surface it cleanly)
    if (!hasMemorization && this.stateService.draft().goal !== 'review-only') {
      this.toast.error('يجب تحديد عنصر واحد على الأقل للحفظ.');
      return;
    }

    // 4. Submit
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

  // Close success state and navigate back to plans page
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
