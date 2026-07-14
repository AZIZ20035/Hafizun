import { Component, HostListener, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-practice-flow',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './practice-flow.component.html',
  styleUrl: './practice-flow.component.css'
})
export class PracticeFlowComponent {
  // Active step inside horizontal scroll flow (0 to 3)
  activeStep = signal<number>(0);

  // Scroll track transform style
  trackTransform = signal<string>('translateX(0px)');

  @HostListener('window:scroll', [])
  onWindowScroll() {
    if (typeof window === 'undefined') return;
    const section = document.getElementById('practice-flow');
    const track = document.getElementById('hscroll-track');
    if (!section || !track) return;

    const rect = section.getBoundingClientRect();
    const scrollRange = section.offsetHeight - window.innerHeight;
    if (scrollRange <= 0) return;

    const ratio = Math.max(0, Math.min(1, -rect.top / scrollRange));
    const panelCount = 4;
    const maxTravel = (panelCount - 1) * window.innerWidth;

    this.trackTransform.set(`translateX(${-ratio * maxTravel}px)`);

    const activeIndex = Math.min(panelCount - 1, Math.floor(ratio * panelCount));
    this.activeStep.set(activeIndex);
  }

  scrollToPanel(index: number) {
    const section = document.getElementById('practice-flow');
    if (!section) return;
    const scrollRange = section.offsetHeight - window.innerHeight;
    const targetScroll = section.offsetTop + (scrollRange * index / 3);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: targetScroll, behavior: 'smooth' });
    }
  }
}
