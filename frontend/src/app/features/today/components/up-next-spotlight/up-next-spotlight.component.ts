import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TodayTask } from '../../models/today.models';

@Component({
  selector: 'app-up-next-spotlight',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './up-next-spotlight.component.html',
  styleUrl: './up-next-spotlight.component.css'
})
export class UpNextSpotlightComponent {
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
