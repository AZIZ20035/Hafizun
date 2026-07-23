import { Component, OnInit, AfterViewInit, ViewChildren, QueryList, ElementRef, inject, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HeaderComponent } from '../../../core/layout/header/header.component';
import { ThemeService } from '../../../core/services/theme.service';
import { gsap, ScrollTrigger } from '../../../core/animations/gsap.utils';

@Component({
  selector: 'app-how-it-works',
  standalone: true,
  imports: [CommonModule, RouterLink, HeaderComponent],
  templateUrl: './how-it-works.component.html',
  styleUrls: ['./how-it-works.component.css']
})
export class HowItWorksComponent implements OnInit, AfterViewInit, OnDestroy {
  public themeService = inject(ThemeService);
  private ctx!: gsap.Context;

  @ViewChildren('stepItem') stepItems!: QueryList<ElementRef>;

  ngOnInit() {
    if (typeof window !== 'undefined') {
      // Force page to start at the top, since Angular's scroll restoration 
      // can sometimes be delayed by lazy-loaded chunks.
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  ngAfterViewInit() {
    if (typeof window === 'undefined') return;
    
    // Give Angular a moment to render the view before calculating scroll positions
    setTimeout(() => {
      const elements = this.stepItems.map(item => item.nativeElement);
      
      this.ctx = gsap.context(() => {
        elements.forEach((el, index) => {
          gsap.fromTo(el, 
            { opacity: 0, y: 50 },
            {
              opacity: 1, 
              y: 0, 
              duration: 0.8,
              ease: 'power3.out',
              scrollTrigger: {
                trigger: el,
                start: 'top 90%', // Trigger slightly earlier
                toggleActions: 'play none none none' // Play once, don't reverse on scroll up
              }
            }
          );
        });
        
        ScrollTrigger.refresh(); // Ensure calculations are accurate
      });
    }, 150);
  }

  ngOnDestroy() {
    if (this.ctx) {
      this.ctx.revert(); // Prevent memory leaks and ghost triggers
    }
  }
}
