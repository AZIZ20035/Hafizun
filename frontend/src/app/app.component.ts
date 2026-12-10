import { Component, OnInit, OnDestroy, Inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { ToastContainerComponent } from '@shared/components/toast-container/toast-container.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, ToastContainerComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit, OnDestroy {
  title = 'hafizun-frontend';

  private scrollHandler: (() => void) | null = null;
  private hideTimeout: any = null;

  constructor(@Inject(PLATFORM_ID) private platformId: Object) {}

  ngOnInit() {
    if (isPlatformBrowser(this.platformId)) {
      this.initCustomScrollbar();
    }
  }

  ngOnDestroy() {
    if (isPlatformBrowser(this.platformId) && this.scrollHandler) {
      window.removeEventListener('scroll', this.scrollHandler);
    }
  }

  private initCustomScrollbar() {
    const container = document.getElementById('customScrollbar');
    const thumb = document.getElementById('customScrollThumb');
    if (!container || !thumb) return;

    this.scrollHandler = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight;
      const winHeight = window.innerHeight;
      const scrollPercent = scrollTop / (docHeight - winHeight);

      // Calculate thumb size proportional to viewport vs document
      const thumbHeight = Math.max((winHeight / docHeight) * winHeight, 40);
      const thumbTop = scrollPercent * (winHeight - thumbHeight);

      thumb.style.height = thumbHeight + 'px';
      thumb.style.top = thumbTop + 'px';

      // Show the thumb
      container.classList.add('is-scrolling');

      // Hide after 1.5s of no scrolling
      if (this.hideTimeout) clearTimeout(this.hideTimeout);
      this.hideTimeout = setTimeout(() => {
        container.classList.remove('is-scrolling');
      }, 1500);
    };

    window.addEventListener('scroll', this.scrollHandler, { passive: true });
  }
}
