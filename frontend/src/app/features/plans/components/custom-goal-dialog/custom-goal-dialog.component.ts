import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';
import { QuranSelectionItem } from '../../models/plan-wizard.models';
import { PageRangeFormComponent } from '../page-range-form/page-range-form.component';
import { SurahSelectorComponent } from '../surah-selector/surah-selector.component';

@Component({
  selector: 'app-custom-goal-dialog',
  standalone: true,
  imports: [CommonModule, PageRangeFormComponent, SurahSelectorComponent],
  templateUrl: './custom-goal-dialog.component.html',
  styleUrl: './custom-goal-dialog.component.css'
})
export class CustomGoalDialogComponent implements OnInit, OnDestroy {
  readonly stateService = inject(PlanWizardStateService);

  customSelectionsDraft = signal<QuranSelectionItem[]>([]);
  overlayActiveTab = signal<'surah' | 'juz' | 'pages'>('surah');
  overlayDrawerOpen = signal<boolean>(false);
  showDiscardConfirm = signal<boolean>(false);

  private previousActiveElementOverlay: HTMLElement | null = null;

  ngOnInit() {
    this.previousActiveElementOverlay = document.activeElement as HTMLElement;
    this.customSelectionsDraft.set([...(this.stateService.draft().customGoalSelections || [])]);
    
    // Disable background scrolling
    document.body.style.overflow = 'hidden';

    // Set focus to close button
    setTimeout(() => {
      const closeBtn = document.getElementById('close-overlay-btn');
      closeBtn?.focus();
    }, 50);
  }

  ngOnDestroy() {
    // Restore background scrolling
    document.body.style.overflow = '';
  }

  closeOverlay(force: boolean = false) {
    if (!force) {
      const confirmed = this.stateService.draft().customGoalSelections || [];
      const draftIds = this.customSelectionsDraft().map(i => i.id).sort().join(',');
      const confirmedIds = confirmed.map(i => i.id).sort().join(',');
      if (draftIds !== confirmedIds) {
        this.showDiscardConfirm.set(true);
        return;
      }
    }

    this.stateService.customGoalOverlayOpen.set(false);
    this.showDiscardConfirm.set(false);

    const confirmed = this.stateService.draft().customGoalSelections || [];
    if (confirmed.length === 0 && this.stateService.draft().goal === 'custom') {
      this.stateService.updateGoal(null);
    }

    // Restore background scrolling
    document.body.style.overflow = '';

    if (this.previousActiveElementOverlay) {
      setTimeout(() => {
        this.previousActiveElementOverlay?.focus();
      }, 50);
    }
  }

  confirmDiscard() {
    this.showDiscardConfirm.set(false);
    this.closeOverlay(true);
  }

  cancelDiscard() {
    this.showDiscardConfirm.set(false);
  }

  confirmCustomGoal() {
    this.stateService.updateCustomGoalSelections(this.customSelectionsDraft());
    this.stateService.customGoalOverlayOpen.set(false);
    
    // Restore background scrolling
    document.body.style.overflow = '';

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

  onPageRangeAdded(rangeItem: QuranSelectionItem) {
    this.customSelectionsDraft.set([...this.customSelectionsDraft(), rangeItem]);
  }

  openOverlayDrawer() {
    this.overlayDrawerOpen.set(true);
  }

  closeOverlayDrawer() {
    this.overlayDrawerOpen.set(false);
  }

  onOverlayKeyDown(event: KeyboardEvent) {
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
