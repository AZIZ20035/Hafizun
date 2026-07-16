import { Component, Input, Output, EventEmitter, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { QuranSelectionItem } from '../../models/plan-wizard.models';

@Component({
  selector: 'app-page-range-form',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './page-range-form.component.html',
  styleUrl: './page-range-form.component.css'
})
export class PageRangeFormComponent {
  @Input() existingItems: QuranSelectionItem[] = [];
  @Output() onAddPageRange = new EventEmitter<QuranSelectionItem>();

  fromPage = signal<number | null>(null);
  toPage = signal<number | null>(null);
  
  fromPageTouched = signal<boolean>(false);
  toPageTouched = signal<boolean>(false);
  
  duplicateError = signal<string>('');
  pageRangeSuccess = signal<boolean>(false);

  // Field-specific validation: start page
  fromPageError = computed(() => {
    if (!this.fromPageTouched()) return '';
    const val = this.fromPage();
    if (val === null || val < 1 || val > 604 || !Number.isInteger(val)) {
      return 'أدخل رقم صفحة صحيحًا بين 1 و604';
    }
    return '';
  });

  // Field-specific validation: end page
  toPageError = computed(() => {
    if (!this.toPageTouched()) return '';
    const val = this.toPage();
    if (val === null || val < 1 || val > 604 || !Number.isInteger(val)) {
      return 'أدخل رقم صفحة صحيحًا بين 1 و604';
    }
    return '';
  });

  // Cross-field validation: from <= to
  rangeRelationshipError = computed(() => {
    const fromVal = this.fromPage();
    const toVal = this.toPage();
    
    // Validate only if both values are entered, valid and at least one is touched
    if (fromVal === null || toVal === null) return '';
    if (fromVal < 1 || fromVal > 604 || toVal < 1 || toVal > 604) return '';
    if (!this.fromPageTouched() && !this.toPageTouched()) return '';
    
    if (fromVal > toVal) {
      return 'يجب أن تكون صفحة البداية أقل من أو تساوي صفحة النهاية';
    }
    return '';
  });

  onFromPageChange(event: Event) {
    const val = (event.target as HTMLInputElement).value;
    this.fromPage.set(val ? parseInt(val, 10) : null);
    this.duplicateError.set('');
  }

  onToPageChange(event: Event) {
    const val = (event.target as HTMLInputElement).value;
    this.toPage.set(val ? parseInt(val, 10) : null);
    this.duplicateError.set('');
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
    this.fromPageTouched.set(true);
    this.toPageTouched.set(true);

    if (!this.isPageRangeFormValid) {
      return;
    }

    const fromVal = this.fromPage()!;
    const toVal = this.toPage()!;
    const id = `pages-${fromVal}-${toVal}`;
    
    // Check duplicate against existingItems list
    const exists = this.existingItems.some(i => i.id === id);
    if (exists) {
      this.duplicateError.set('هذا النطاق مضاف بالفعل');
      return;
    }

    const rangeItem: QuranSelectionItem = {
      id,
      type: 'page-range' as const,
      name: 'ورد صفحات',
      subtitle: `من صفحة ${fromVal} إلى ${toVal}`,
      fromPage: fromVal,
      toPage: toVal
    };

    this.onAddPageRange.emit(rangeItem);

    // Clear inputs and touch status
    this.fromPage.set(null);
    this.toPage.set(null);
    this.fromPageTouched.set(false);
    this.toPageTouched.set(false);
    this.duplicateError.set('');

    // Trigger success feedback
    this.pageRangeSuccess.set(true);
    setTimeout(() => this.pageRangeSuccess.set(false), 1500);
  }
}
