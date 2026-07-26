import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';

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
  readonly expanded = signal(false);

  readonly navItems = [
    {
      link: '/app/today',
      label: 'اليوم',
      tour: 'today',
      icon: 'today',
    },
    {
      link: '/app/plans',
      label: 'الخطط',
      tour: 'plans',
      icon: 'plans',
    },
    {
      link: '/app/manage-plans',
      label: 'إدارة الخطط',
      tour: 'manage',
      icon: 'manage',
    },
    {
      link: '/app/tarteel',
      label: 'التلاوة',
      tour: 'tarteel',
      icon: 'tarteel',
    },
    {
      link: '/app/progress',
      label: 'التقدم',
      tour: 'progress',
      icon: 'progress',
    },
  ] as const;

  ngOnInit(): void {
    const saved = localStorage.getItem(STORAGE_KEY);
    const isExpanded = saved === '1';
    this.expanded.set(isExpanded);
    this.applyExpandedState(isExpanded);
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
