import { Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';
import { QuranSelectionItem } from '../../models/plan-wizard.models';

@Component({
  selector: 'app-previous-memorization',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './previous-memorization.component.html',
  styleUrl: './previous-memorization.component.css'
})
export class PreviousMemorizationComponent {
  readonly stateService = inject(PlanWizardStateService);
  readonly router = inject(Router);

  // Active tab state: 'surah' | 'juz' | 'pages'
  activeTab = signal<'surah' | 'juz' | 'pages'>('surah');

  // Plan generation process state: 'idle' | 'generating' | 'success'
  generationStatus = signal<'idle' | 'generating' | 'success'>('idle');

  // Drawer open state
  drawerOpen = signal<boolean>(false);
  private previousActiveElement: HTMLElement | null = null;

  // Page range input states
  fromPage = signal<number | null>(null);
  toPage = signal<number | null>(null);
  pageRangeError = signal<string>('');
  pageRangeSuccess = signal<boolean>(false);

  // Juz list from state service
  get juzList() {
    return this.stateService.juzList;
  }

  // Surah list from state service
  get surahList() {
    return this.stateService.surahList;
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

  // Page range validation helpers
  onFromPageChange(event: Event) {
    const val = (event.target as HTMLInputElement).value;
    this.fromPage.set(val ? parseInt(val, 10) : null);
    this.pageRangeError.set('');
  }

  onToPageChange(event: Event) {
    const val = (event.target as HTMLInputElement).value;
    this.toPage.set(val ? parseInt(val, 10) : null);
    this.pageRangeError.set('');
  }

  get isPageRangeFormValid(): boolean {
    const fromVal = this.fromPage();
    const toVal = this.toPage();
    if (fromVal === null || toVal === null) return false;
    if (fromVal < 1 || fromVal > 604 || toVal < 1 || toVal > 604) return false;
    if (fromVal > toVal) return false;
    return true;
  }

  addPageRange() {
    const fromVal = this.fromPage();
    const toVal = this.toPage();

    if (fromVal === null || toVal === null) {
      this.pageRangeError.set('أدخل رقم صفحة صحيحًا بين 1 و604');
      return;
    }

    if (fromVal < 1 || fromVal > 604 || toVal < 1 || toVal > 604) {
      this.pageRangeError.set('أدخل رقم صفحة صحيحًا بين 1 و604');
      return;
    }

    if (fromVal > toVal) {
      this.pageRangeError.set('يجب أن تكون صفحة البداية أقل من أو تساوي صفحة النهاية');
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

    const added = this.stateService.addPreviousMemorization(rangeItem);
    if (!added) {
      this.pageRangeError.set('هذا النطاق مضاف بالفعل');
      return;
    }

    // Clear inputs and error
    this.fromPage.set(null);
    this.toPage.set(null);
    this.pageRangeError.set('');

    // Trigger success feedback animation state
    this.pageRangeSuccess.set(true);
    setTimeout(() => this.pageRangeSuccess.set(false), 1500);
  }

  // Navigate back to Session Pace step
  goBack() {
    this.router.navigate(['/plans/create/pace']);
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
    const finalDraft = this.stateService.draft();
    console.log('Finalizing Memorization Plan Draft:', finalDraft);
    this.generationStatus.set('generating');

    setTimeout(() => {
      this.generationStatus.set('success');
    }, 2200);
  }

  // Close success state and navigate back to plans page
  exitWizard() {
    this.stateService.resetWizard();
    this.router.navigate(['/app/plans']);
  }
}
