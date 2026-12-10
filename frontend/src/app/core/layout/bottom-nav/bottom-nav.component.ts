import { Component, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ActivePlanService } from '@core/services/active-plan.service';

@Component({
  selector: 'app-bottom-nav',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './bottom-nav.component.html',
})
export class BottomNavComponent {
  private readonly activePlanService = inject(ActivePlanService);

  readonly activePlanLink = computed(() => {
    const planId = this.activePlanService.currentPlanId();
    return planId ? `/app/plans/${planId}` : '/app/plans';
  });
}
