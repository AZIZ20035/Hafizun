import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReviewTask } from '../../models/today.models';

@Component({
  selector: 'app-up-next-spotlight',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './up-next-spotlight.component.html',
  styleUrl: './up-next-spotlight.component.css'
})
export class UpNextSpotlightComponent {
  @Input() task: ReviewTask | null = null;
  @Output() start = new EventEmitter<ReviewTask>();

  onStart() {
    if (this.task && this.task.computedStatus === 'available') {
      this.start.emit(this.task);
    }
  }
}
