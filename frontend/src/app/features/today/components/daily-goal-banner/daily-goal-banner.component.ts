import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-daily-goal-banner',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './daily-goal-banner.component.html',
  styleUrl: './daily-goal-banner.component.css'
})
export class DailyGoalBannerComponent {
  @Input() memorizationCompleted: number = 0;
  @Input() memorizationTotal: number = 0;
  @Input() reviewCompleted: number = 0;
  @Input() reviewTotal: number = 0;
  @Input() overallCompleted: number = 0;
  @Input() overallTotal: number = 0;

  get overallProgressPercentage(): number {
    if (!this.overallTotal || this.overallTotal === 0) return 0;
    return Math.min(100, Math.round((this.overallCompleted / this.overallTotal) * 100));
  }

  get memorizationProgressPercentage(): number {
    if (!this.memorizationTotal || this.memorizationTotal === 0) return 0;
    return Math.min(100, Math.round((this.memorizationCompleted / this.memorizationTotal) * 100));
  }

  get reviewProgressPercentage(): number {
    if (!this.reviewTotal || this.reviewTotal === 0) return 0;
    return Math.min(100, Math.round((this.reviewCompleted / this.reviewTotal) * 100));
  }

  toArabicNumerals(num: number): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return num.toString().split('').map(digit => {
      const val = parseInt(digit, 10);
      return isNaN(val) ? digit : arabicDigits[val];
    }).join('');
  }
}
