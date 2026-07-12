import { Component, AfterViewInit, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { gsap } from '@core/animations/gsap.utils';

@Component({
  selector: 'app-hello',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './hello.component.html',
  styleUrl: './hello.component.css',
})
export class HelloComponent implements AfterViewInit {
  @ViewChild('hero') heroRef!: ElementRef;
  @ViewChild('title') titleRef!: ElementRef;
  @ViewChild('subtitle') subtitleRef!: ElementRef;
  @ViewChild('ctaBtn') ctaBtnRef!: ElementRef;
  @ViewChild('featuresRow') featuresRowRef!: ElementRef;

  ngAfterViewInit(): void {
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    tl.from(this.titleRef.nativeElement, { y: -40, opacity: 0, duration: 0.8 })
      .from(this.subtitleRef.nativeElement, { y: 20, opacity: 0, duration: 0.6 }, '-=0.4')
      .from(this.ctaBtnRef.nativeElement, { scale: 0.8, opacity: 0, duration: 0.5 }, '-=0.3')
      .from('.feature-card', { y: 40, opacity: 0, duration: 0.5, stagger: 0.15 }, '-=0.2');
  }
}
