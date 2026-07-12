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
  isScrolled = signal(false);

  ngAfterViewInit() {
    // Entrance animation
    gsap.from(this.headerRef.nativeElement, {
      y: -100,
      opacity: 0,
      duration: 0.8,
      ease: 'power3.out'
    });

    // Add shadow on scroll
    window.addEventListener('scroll', () => {
      this.isScrolled.set(window.scrollY > 20);
    });
  }
}
