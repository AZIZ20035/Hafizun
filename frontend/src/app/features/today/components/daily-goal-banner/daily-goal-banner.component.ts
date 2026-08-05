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
  @Input() completedCount: number = 0;
  @Input() totalCount: number = 0;

  get progressPercentage(): number {
    if (this.totalCount === 0) return 0;
    return Math.round((this.completedCount / this.totalCount) * 100);
  }
}
