import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReviewTask } from '../../models/today.models';

@Component({
  selector: 'app-sticky-start-bar',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './sticky-start-bar.component.html',
  styleUrl: './sticky-start-bar.component.css'
})
export class StickyStartBarComponent {
  @Input() task: ReviewTask | null = null;
  @Output() start = new EventEmitter<ReviewTask>();

  onStart() {
    if (this.task) {
      this.start.emit(this.task);
    }
  }
}
