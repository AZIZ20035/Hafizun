import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'hafizun_sidebar_expanded';
export const WIDTH_COLLAPSED = '84px';
export const WIDTH_EXPANDED = '220px';

@Injectable({
  providedIn: 'root',
})
export class SidebarService {
  readonly expanded = signal(false);

  constructor() {
    if (typeof localStorage !== 'undefined') {
      const isExpanded = localStorage.getItem(STORAGE_KEY) === '1';
      this.expanded.set(isExpanded);
      this.applyExpandedState(isExpanded);
    }
  }

  toggleExpanded(): void {
    const next = !this.expanded();
    this.setExpanded(next);
  }

  collapse(): void {
    this.setExpanded(false);
  }

  expand(): void {
    this.setExpanded(true);
  }

  setExpanded(isExpanded: boolean): void {
    this.expanded.set(isExpanded);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, isExpanded ? '1' : '0');
    }
    this.applyExpandedState(isExpanded);
  }

  private applyExpandedState(isExpanded: boolean): void {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('sidebar-expanded', isExpanded);
      document.documentElement.style.setProperty(
        '--sidebar-width',
        isExpanded ? WIDTH_EXPANDED : WIDTH_COLLAPSED
      );
    }
  }
}
