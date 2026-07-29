import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

export type ReviewFilter = 'all' | 'near' | 'far';

@Component({
  selector: 'app-segmented-filters',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './segmented-filters.component.html',
  styleUrl: './segmented-filters.component.css'
})
export class SegmentedFiltersComponent {
  @Input() selectedFilter: ReviewFilter = 'all';
  @Output() filterChange = new EventEmitter<ReviewFilter>();

  setFilter(filter: ReviewFilter) {
    this.selectedFilter = filter;
    this.filterChange.emit(filter);
  }
}
