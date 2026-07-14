import { Component, AfterViewInit, ElementRef, ViewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { gsap } from '@core/animations/gsap.utils';

@Component({
  selector: 'app-hero',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './hero.component.html',
  styleUrl: './hero.component.css'
})
export class HeroComponent implements AfterViewInit {
  @ViewChild('hero') heroRef!: ElementRef;
  @ViewChild('title') titleRef!: ElementRef;
  @ViewChild('subtitle') subtitleRef!: ElementRef;
  @ViewChild('ctaBtn') ctaBtnRef!: ElementRef;

  ngAfterViewInit(): void {
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    if (this.titleRef && this.titleRef.nativeElement) {
      tl.from(this.titleRef.nativeElement, { y: -40, opacity: 0, duration: 0.8 });
    }
    if (this.subtitleRef && this.subtitleRef.nativeElement) {
      tl.from(this.subtitleRef.nativeElement, { y: 20, opacity: 0, duration: 0.6 }, '-=0.4');
    }
    if (this.ctaBtnRef && this.ctaBtnRef.nativeElement) {
      tl.from(this.ctaBtnRef.nativeElement, { scale: 0.8, opacity: 0, duration: 0.5 }, '-=0.3');
    }
  }
}
