import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReviewFilter } from '../../models/today.models';

@Component({
  selector: 'app-segmented-filters',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './segmented-filters.component.html',
  styleUrl: './segmented-filters.component.css'
})
export class SegmentedFiltersComponent {
  @Input() selectedFilter: ReviewFilter = 'all';
  @Input() allCount: number = 0;
  @Input() memorizationCount: number = 0;
  @Input() nearCount: number = 0;
  @Input() farCount: number = 0;

  @Output() filterChange = new EventEmitter<ReviewFilter>();

  setFilter(filter: ReviewFilter) {
    this.selectedFilter = filter;
    this.filterChange.emit(filter);
  }

  toArabicNumerals(num: number): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return num.toString().split('').map(digit => {
      const val = parseInt(digit, 10);
      return isNaN(val) ? digit : arabicDigits[val];
    }).join('');
  }
}
