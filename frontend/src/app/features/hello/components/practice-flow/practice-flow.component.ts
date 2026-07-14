import { Component, HostListener, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';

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

  ngOnInit() {
    this.onWindowScroll();
  }

  @HostListener('window:resize', [])
  onResize() {
    this.onWindowScroll();
  }

  @HostListener('window:scroll', [])
  onWindowScroll() {
    if (typeof window === 'undefined') return;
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
    
    if (w < 768) {
      cardWidth = w * 0.92; // 92% of screen width on mobile
      gap = 16;
    }
    
    this.cardWidthPx.set(cardWidth);
    this.trackPadding.set(`0 ${(w - cardWidth) / 2}px`);

    // Move to the right (positive translation) to show successive cards placed to the left in RTL
    const maxTravel = 3 * (cardWidth + gap);
    const translate = ratio * maxTravel;

    this.trackTransform.set(`translateX(${translate}px)`);

    const activeIndex = Math.min(3, Math.floor(ratio * 4));
    this.activeStep.set(activeIndex);
  }

  scrollToStep(index: number) {
    const section = document.getElementById('practice-flow');
    if (!section) return;
    const scrollRange = section.offsetHeight - window.innerHeight;
    const targetScroll = section.offsetTop + (scrollRange * (index / 3));
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: targetScroll, behavior: 'smooth' });
    }
  }
}
