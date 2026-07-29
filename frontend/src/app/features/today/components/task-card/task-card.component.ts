import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReviewTask } from '../../models/today.models';

@Component({
  selector: 'app-task-card',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './task-card.component.html',
  styleUrl: './task-card.component.css'
})
export class TaskCardComponent {
  @Input() task!: ReviewTask;
  @Output() start = new EventEmitter<ReviewTask>();

  onCardClick() {
    if (this.task.computedStatus === 'available') {
      this.start.emit(this.task);
    }
  }
}
