import { Component, AfterViewInit, ViewChild, ElementRef, signal, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { gsap } from '@core/animations/gsap.utils';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './header.component.html',
})
export class HeaderComponent implements AfterViewInit, OnDestroy {
  @ViewChild('headerRef') headerRef!: ElementRef;

  isScrolled = signal<boolean>(false);
  mobileMenuOpen = signal<boolean>(false);
  /** 'dark' = header over a dark section (hero), 'light' = header over a light section */
  activeTheme = signal<'dark' | 'light'>('dark');

  private observer?: IntersectionObserver;

  ngAfterViewInit() {
    // Entrance animation
    if (this.headerRef?.nativeElement) {
      gsap.from(this.headerRef.nativeElement, {
        y: -100,
        opacity: 0,
        duration: 0.8,
        ease: 'power3.out',
      });
    }

    if (typeof window === 'undefined') return;

    // Track scroll for collapsed state
    window.addEventListener('scroll', this.onScroll, { passive: true });

    // IntersectionObserver: watch every section with a data-header-theme attribute
    this.observer = new IntersectionObserver(
      (entries) => {
        // Find the entry closest to the top of the viewport (most "active")
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

        if (visible.length > 0) {
          const theme = (visible[0].target as HTMLElement).getAttribute('data-header-theme') as 'dark' | 'light';
          if (theme) this.activeTheme.set(theme);
        }
      },
      {
        // Trigger when a section enters the top 20% of the viewport
        rootMargin: '-0px 0px -80% 0px',
        threshold: 0,
      }
    );

    // Observe all themed sections
    document.querySelectorAll('[data-header-theme]').forEach((el) => {
      this.observer!.observe(el);
    });
  }

  ngOnDestroy() {
    window.removeEventListener('scroll', this.onScroll);
    this.observer?.disconnect();
  }

  private onScroll = () => {
    this.isScrolled.set(window.scrollY > 80);
  };

  toggleMenu() {
    this.mobileMenuOpen.update((open) => !open);
  }

  closeMenu() {
    this.mobileMenuOpen.set(false);
  }
}
