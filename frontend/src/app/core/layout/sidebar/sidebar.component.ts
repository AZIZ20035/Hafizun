import { Component, OnInit, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ActivePlanService } from '@core/services/active-plan.service';
import { SidebarService } from '@core/services/sidebar.service';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './sidebar.component.html',
  host: {
    '[class.sidebar-host--expanded]': 'expanded()',
  },
})
export class SidebarComponent implements OnInit {
  private readonly activePlanService = inject(ActivePlanService);
  private readonly sidebarService = inject(SidebarService);

  readonly expanded = this.sidebarService.expanded;

  readonly activePlanLink = computed(() => {
    const planId = this.activePlanService.currentPlanId();
    return planId ? `/app/plans/${planId}` : '/app/plans';
  });

  ngOnInit(): void {
    this.activePlanService.resolveContext();
  }

  toggleExpanded(): void {
    this.sidebarService.toggleExpanded();
  }
}
