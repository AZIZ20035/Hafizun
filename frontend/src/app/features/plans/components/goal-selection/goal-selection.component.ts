import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';
import { PlanGoal, QuranSelectionItem } from '../../models/plan-wizard.models';

@Component({
  selector: 'app-goal-selection',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './goal-selection.component.html',
  styleUrl: './goal-selection.component.css'
})
export class GoalSelectionComponent implements OnInit {
  readonly stateService = inject(PlanWizardStateService);
  readonly router = inject(Router);

  // Confirmed custom goal selections
  customGoalSelectionsConfirmed: QuranSelectionItem[] = [];

  // Overlay state signals
  overlayOpen = signal<boolean>(false);
  overlayDrawerOpen = signal<boolean>(false);
  showDiscardConfirm = signal<boolean>(false);
  customSelectionsDraft = signal<QuranSelectionItem[]>([]);

  // Page range input states inside overlay
  overlayFromPage = signal<number | null>(null);
  overlayToPage = signal<number | null>(null);
  overlayPageRangeError = signal<string>('');
  overlayPageRangeSuccess = signal<boolean>(false);

  // Active tab inside overlay
  overlayActiveTab = signal<'surah' | 'juz' | 'pages'>('surah');

  private previousActiveElementOverlay: HTMLElement | null = null;

  ngOnInit() {
    this.customGoalSelectionsConfirmed = [...(this.stateService.draft().customGoalSelections || [])];
  }

  // Selected goal getter from shared signal state
  get selectedGoal() {
    return this.stateService.draft().goal;
  }

  // Set selected goal
  selectGoal(goal: PlanGoal) {
    if (this.selectedGoal === goal) {
      if (goal === 'custom') {
        this.openOverlay();
      } else {
        this.stateService.updateGoal(null);
      }
    } else {
      this.stateService.updateGoal(goal);
      if (goal === 'custom') {
        this.openOverlay();
      }
    }
  }

  // Action to navigate to the next step
  goNext() {
    if (this.stateService.isGoalValid()) {
      this.router.navigate(['/plans/create/rhythm']);
    }
  }

  // Overlay operations
  openOverlay() {
    this.previousActiveElementOverlay = document.activeElement as HTMLElement;
    this.customSelectionsDraft.set([...this.customGoalSelectionsConfirmed]);
    this.overlayOpen.set(true);
    this.overlayDrawerOpen.set(false);
    this.showDiscardConfirm.set(false);
    this.overlayFromPage.set(null);
    this.overlayToPage.set(null);
    this.overlayPageRangeError.set('');
    
    setTimeout(() => {
      const closeBtn = document.getElementById('close-overlay-btn');
      closeBtn?.focus();
    }, 50);
  }

  closeOverlay(force: boolean = false) {
    if (!force) {
      const draftIds = this.customSelectionsDraft().map(i => i.id).sort().join(',');
      const confirmedIds = this.customGoalSelectionsConfirmed.map(i => i.id).sort().join(',');
      if (draftIds !== confirmedIds) {
        this.showDiscardConfirm.set(true);
        return;
      }
    }

    this.overlayOpen.set(false);
    this.showDiscardConfirm.set(false);

    if (this.customGoalSelectionsConfirmed.length === 0 && this.selectedGoal === 'custom') {
      this.stateService.updateGoal(null);
    }

    if (this.previousActiveElementOverlay) {
      setTimeout(() => {
        this.previousActiveElementOverlay?.focus();
      }, 50);
    }
  }

  confirmDiscard() {
    this.overlayOpen.set(false);
    this.showDiscardConfirm.set(false);
    if (this.customGoalSelectionsConfirmed.length === 0 && this.selectedGoal === 'custom') {
      this.stateService.updateGoal(null);
    }
    if (this.previousActiveElementOverlay) {
      setTimeout(() => {
        this.previousActiveElementOverlay?.focus();
      }, 50);
    }
  }

  cancelDiscard() {
    this.showDiscardConfirm.set(false);
  }

  confirmCustomGoal() {
    this.customGoalSelectionsConfirmed = [...this.customSelectionsDraft()];
    this.stateService.updateCustomGoalSelections(this.customGoalSelectionsConfirmed);
    this.overlayOpen.set(false);
    this.showDiscardConfirm.set(false);
    if (this.previousActiveElementOverlay) {
      setTimeout(() => {
        this.previousActiveElementOverlay?.focus();
      }, 50);
    }
  }

  setOverlayTab(tab: 'surah' | 'juz' | 'pages') {
    this.overlayActiveTab.set(tab);
  }

  isDraftItemSelected(itemId: string): boolean {
    return this.customSelectionsDraft().some(i => i.id === itemId);
  }

  toggleDraftItem(item: QuranSelectionItem) {
    const current = this.customSelectionsDraft();
    const exists = current.some(i => i.id === item.id);
    if (exists) {
      this.customSelectionsDraft.set(current.filter(i => i.id !== item.id));
    } else {
      this.customSelectionsDraft.set([...current, item]);
    }
  }

  removeDraftItem(itemId: string) {
    const current = this.customSelectionsDraft();
    this.customSelectionsDraft.set(current.filter(i => i.id !== itemId));
  }

  clearAllDraft() {
    if (confirm('هل أنت متأكد من رغبتك في إفراغ جميع العناصر المحددة؟')) {
      this.customSelectionsDraft.set([]);
    }
  }

  // Page range validation helpers inside overlay
  onOverlayFromPageChange(event: Event) {
    const val = (event.target as HTMLInputElement).value;
    this.overlayFromPage.set(val ? parseInt(val, 10) : null);
    this.overlayPageRangeError.set('');
  }

  onOverlayToPageChange(event: Event) {
    const val = (event.target as HTMLInputElement).value;
    this.overlayToPage.set(val ? parseInt(val, 10) : null);
    this.overlayPageRangeError.set('');
  }

  get isOverlayPageRangeFormValid(): boolean {
    const fromVal = this.overlayFromPage();
    const toVal = this.overlayToPage();
    if (fromVal === null || toVal === null) return false;
    if (fromVal < 1 || fromVal > 604 || toVal < 1 || toVal > 604) return false;
    if (fromVal > toVal) return false;
    return true;
  }

  addOverlayPageRange() {
    const fromVal = this.overlayFromPage();
    const toVal = this.overlayToPage();

    if (fromVal === null || toVal === null) {
      this.overlayPageRangeError.set('أدخل رقم صفحة صحيحًا بين 1 و604');
      return;
    }

    if (fromVal < 1 || fromVal > 604 || toVal < 1 || toVal > 604) {
      this.overlayPageRangeError.set('أدخل رقم صفحة صحيحًا بين 1 و604');
      return;
    }

    if (fromVal > toVal) {
      this.overlayPageRangeError.set('يجب أن تكون صفحة البداية أقل من أو تساوي صفحة النهاية');
      return;
    }

    const id = `pages-${fromVal}-${toVal}`;
    const rangeItem: QuranSelectionItem = {
      id,
      type: 'page-range' as const,
      name: 'ورد صفحات',
      subtitle: `من صفحة ${fromVal} إلى ${toVal}`,
      fromPage: fromVal,
      toPage: toVal
    };

    const current = this.customSelectionsDraft();
    const exists = current.some(i => i.id === id);
    if (exists) {
      this.overlayPageRangeError.set('هذا النطاق مضاف بالفعل');
      return;
    }

    this.customSelectionsDraft.set([...current, rangeItem]);

    // Clear inputs and error
    this.overlayFromPage.set(null);
    this.overlayToPage.set(null);
    this.overlayPageRangeError.set('');

    // Trigger success feedback
    this.overlayPageRangeSuccess.set(true);
    setTimeout(() => this.overlayPageRangeSuccess.set(false), 1500);
  }

  openOverlayDrawer() {
    this.overlayDrawerOpen.set(true);
  }

  closeOverlayDrawer() {
    this.overlayDrawerOpen.set(false);
  }

  onOverlayKeyDown(event: KeyboardEvent) {
    if (!this.overlayOpen()) return;

    if (event.key === 'Escape') {
      if (this.showDiscardConfirm()) {
        this.cancelDiscard();
      } else if (this.overlayDrawerOpen()) {
        this.overlayDrawerOpen.set(false);
      } else {
        this.closeOverlay();
      }
      event.preventDefault();
      return;
    }

    if (event.key === 'Tab') {
      const container = document.getElementById('custom-goal-overlay-container');
      if (!container) return;

      const focusables = container.querySelectorAll<HTMLElement>(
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
}
