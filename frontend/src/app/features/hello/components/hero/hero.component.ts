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
  @ViewChild('badge') badgeRef!: ElementRef;
  @ViewChild('title') titleRef!: ElementRef;
  @ViewChild('aiSubLabel') aiSubLabelRef!: ElementRef;
  @ViewChild('subtitle') subtitleRef!: ElementRef;
  @ViewChild('ctaBtn') ctaBtnRef!: ElementRef;
  @ViewChild('socialProof') socialProofRef!: ElementRef;

  ngAfterViewInit(): void {
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    if (this.badgeRef && this.badgeRef.nativeElement) {
      tl.from(this.badgeRef.nativeElement, { y: -20, opacity: 0, duration: 0.6 });
    }
    if (this.titleRef && this.titleRef.nativeElement) {
      tl.from(this.titleRef.nativeElement, { y: 30, opacity: 0, duration: 0.8 }, '-=0.4');
    }
    if (this.aiSubLabelRef && this.aiSubLabelRef.nativeElement) {
      tl.from(this.aiSubLabelRef.nativeElement, { y: 20, opacity: 0, duration: 0.6 }, '-=0.4');
    }
    if (this.subtitleRef && this.subtitleRef.nativeElement) {
      tl.from(this.subtitleRef.nativeElement, { y: 20, opacity: 0, duration: 0.6 }, '-=0.4');
    }
    if (this.ctaBtnRef && this.ctaBtnRef.nativeElement) {
      tl.from(this.ctaBtnRef.nativeElement, { scale: 0.95, opacity: 0, duration: 0.5 }, '-=0.3');
    }
    if (this.socialProofRef && this.socialProofRef.nativeElement) {
      tl.from(this.socialProofRef.nativeElement, { y: 15, opacity: 0, duration: 0.5 }, '-=0.3');
    }
  }
}
