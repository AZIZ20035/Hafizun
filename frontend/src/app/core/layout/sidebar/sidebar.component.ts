import { Component, OnDestroy, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ActivePlanService } from '@core/services/active-plan.service';

const STORAGE_KEY = 'hafizun_sidebar_expanded';
const WIDTH_COLLAPSED = '84px';
const WIDTH_EXPANDED = '220px';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './sidebar.component.html',
  host: {
    '[class.sidebar-host--expanded]': 'expanded()',
  },
})
export class SidebarComponent implements OnInit, OnDestroy {
  private readonly activePlanService = inject(ActivePlanService);

  readonly expanded = signal(false);

  readonly activePlanLink = computed(() => {
    const planId = this.activePlanService.currentPlanId();
    return planId ? `/app/plans/${planId}` : '/app/plans';
  });

  ngOnInit(): void {
    const isExpanded = localStorage.getItem(STORAGE_KEY) === '1';
    this.expanded.set(isExpanded);
    this.applyExpandedState(isExpanded);
    this.activePlanService.resolveContext();
  }

  ngOnDestroy(): void {
    document.documentElement.classList.remove('sidebar-expanded');
    document.documentElement.style.removeProperty('--sidebar-width');
  }

  toggleExpanded(): void {
    const next = !this.expanded();
    this.expanded.set(next);
    localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    this.applyExpandedState(next);
  }

  private applyExpandedState(isExpanded: boolean): void {
    document.documentElement.classList.toggle('sidebar-expanded', isExpanded);
    document.documentElement.style.setProperty(
      '--sidebar-width',
      isExpanded ? WIDTH_EXPANDED : WIDTH_COLLAPSED
    );
  }
}
