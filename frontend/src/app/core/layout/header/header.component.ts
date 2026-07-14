import { Component, AfterViewInit, ViewChild, ElementRef, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { gsap } from '@core/animations/gsap.utils';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './header.component.html',
})
export class HeaderComponent implements AfterViewInit {
  @ViewChild('headerRef') headerRef!: ElementRef;

  isScrolled = signal<boolean>(false);
  mobileMenuOpen = signal<boolean>(false);

  ngAfterViewInit() {
    // Entrance animations for the navbar
    if (this.headerRef && this.headerRef.nativeElement) {
      gsap.from(this.headerRef.nativeElement, {
        y: -100,
        opacity: 0,
        duration: 0.8,
        ease: 'power3.out',
      });
    }

    // Capture scrolling to apply shadows to navbar
    if (typeof window !== 'undefined') {
      window.addEventListener('scroll', () => {
        this.isScrolled.set(window.scrollY > 20);
      });
    }
  }

  toggleMenu() {
    this.mobileMenuOpen.update((open) => !open);
  }

  closeMenu() {
    this.mobileMenuOpen.set(false);
  }
}
