import { Component, AfterViewInit, ViewChild, ElementRef, signal, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { gsap } from '@core/animations/gsap.utils';
import { ThemeService } from '@core/services/theme.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './header.component.html',
})
export class HeaderComponent implements AfterViewInit, OnDestroy {
  @ViewChild('headerRef') headerRef!: ElementRef;
  
  public readonly themeService = inject(ThemeService);

  /** true once the user scrolls past the hero section */
  pastHero = signal<boolean>(false);
  mobileMenuOpen = signal<boolean>(false);

  private heroEl?: Element;

  ngAfterViewInit() {
    if (this.headerRef?.nativeElement) {
      gsap.from(this.headerRef.nativeElement, {
        y: -80,
        opacity: 0,
        duration: 0.7,
        ease: 'power3.out',
      });
    }

    if (typeof window === 'undefined') return;

    // Wait one tick so Angular has rendered all children
    setTimeout(() => {
      this.heroEl = document.querySelector('[data-section="hero"]') ?? undefined;
      if (!this.heroEl) return;

      const observer = new IntersectionObserver(
        ([entry]) => {
          // pastHero = true when hero is NO LONGER visible
          this.pastHero.set(!entry.isIntersecting);
        },
        { threshold: 0.05 }
      );
      observer.observe(this.heroEl);
    });
  }

  ngOnDestroy() {}

  toggleMenu() {
    this.mobileMenuOpen.update((v) => !v);
  }

  closeMenu() {
    this.mobileMenuOpen.set(false);
  }
}
