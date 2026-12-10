import { Component, HostListener, signal, OnInit, Inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';

@Component({
  selector: 'app-practice-flow',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './practice-flow.component.html',
  styleUrl: './practice-flow.component.css'
})
export class PracticeFlowComponent implements OnInit {
  // Active step inside horizontal scroll flow (0 to 3)
  activeStep = signal<number>(0);

  // Scroll track styles dynamically calculated
  trackTransform = signal<string>('translateX(0px)');
  trackPadding = signal<string>('0px');
  cardWidthPx = signal<number>(1024);
  isMobile = signal<boolean>(false);

  constructor(@Inject(PLATFORM_ID) private platformId: Object) {}

  ngOnInit() {
    if (isPlatformBrowser(this.platformId)) {
      this.checkViewport();
      this.onWindowScroll();
    }
  }

  @HostListener('window:resize', [])
  onResize() {
    if (isPlatformBrowser(this.platformId)) {
      this.checkViewport();
      this.onWindowScroll();
    }
  }

  private checkViewport() {
    if (typeof window !== 'undefined') {
      this.isMobile.set(window.innerWidth < 768);
    }
  }

  @HostListener('window:scroll', [])
  onWindowScroll() {
    if (typeof window === 'undefined' || !isPlatformBrowser(this.platformId)) return;
    
    // If mobile, calculations are handled by scroll snap + onTrackScroll
    if (this.isMobile()) {
      const w = window.innerWidth;
      this.cardWidthPx.set(w * 0.88);
      this.trackPadding.set('0px');
      this.trackTransform.set('none');
      return;
    }

    const section = document.getElementById('practice-flow');
    const track = document.getElementById('hscroll-track');
    if (!section || !track) return;

    const rect = section.getBoundingClientRect();
    const scrollRange = section.offsetHeight - window.innerHeight;
    
    let ratio = 0;
    if (scrollRange > 0) {
       ratio = Math.max(0, Math.min(1, -rect.top / scrollRange));
    }
    
    const w = window.innerWidth;
    let cardWidth = Math.min(w * 0.85, 1400); // 85% of screen width, max 1400px
    let gap = 40;
    
    this.cardWidthPx.set(cardWidth);
    this.trackPadding.set(`0 ${(w - cardWidth) / 2}px`);

    // Move to the right (positive translation) to show successive cards placed to the left in RTL
    const maxTravel = 3 * (cardWidth + gap);
    const translate = ratio * maxTravel;

    this.trackTransform.set(`translateX(${translate}px)`);

    const activeIndex = Math.min(3, Math.floor(ratio * 4));
    this.activeStep.set(activeIndex);
  }

  onTrackScroll(event: Event) {
    if (!this.isMobile()) return;
    const viewport = event.target as HTMLElement;
    const track = document.getElementById('hscroll-track');
    if (!viewport || !track) return;

    const cards = track.querySelectorAll('.carousel-card');
    const viewportRect = viewport.getBoundingClientRect();
    const viewportCenter = viewportRect.left + viewportRect.width / 2;

    let closestIndex = 0;
    let minDistance = Infinity;

    cards.forEach((card, index) => {
      const cardRect = card.getBoundingClientRect();
      const cardCenter = cardRect.left + cardRect.width / 2;
      const distance = Math.abs(cardCenter - viewportCenter);
      if (distance < minDistance) {
        minDistance = distance;
        closestIndex = index;
      }
    });

    this.activeStep.set(closestIndex);
  }

  scrollToStep(index: number) {
    if (this.isMobile()) {
      const track = document.getElementById('hscroll-track');
      if (track) {
        const cards = track.querySelectorAll('.carousel-card');
        if (cards[index]) {
          cards[index].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        }
      }
      return;
    }

    const section = document.getElementById('practice-flow');
    if (!section) return;
    const scrollRange = section.offsetHeight - window.innerHeight;
    const targetScroll = section.offsetTop + (scrollRange * (index / 3));
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: targetScroll, behavior: 'smooth' });
    }
  }
}
