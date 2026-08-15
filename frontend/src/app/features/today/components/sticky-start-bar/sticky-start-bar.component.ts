import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TodayTask } from '../../models/today.models';

@Component({
  selector: 'app-sticky-start-bar',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './sticky-start-bar.component.html',
  styleUrl: './sticky-start-bar.component.css'
})
export class StickyStartBarComponent {
  @Input() task!: TodayTask;
  @Output() start = new EventEmitter<TodayTask>();

  onStart() {
    if (this.task && this.task.status === 'available') {
      this.start.emit(this.task);
    }
  }

  toArabicNumerals(num: number): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return num.toString().split('').map(digit => {
      const val = parseInt(digit, 10);
      return isNaN(val) ? digit : arabicDigits[val];
    }).join('');
  }
}
