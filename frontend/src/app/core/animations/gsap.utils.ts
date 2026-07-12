import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { TextPlugin } from 'gsap/TextPlugin';

// Register GSAP plugins here
gsap.registerPlugin(ScrollTrigger, TextPlugin);

/**
 * GSAP Animation Utilities
 * ─────────────────────────
 * Import `gsap` and these helpers in any Angular component.
 * Use ngAfterViewInit() + ViewChild/@ViewChildren to get element refs.
 *
 * Quick usage in a component:
 *
 *   import gsap from 'gsap';
 *   import { fadeIn, slideUp } from '@core/animations/gsap.utils';
 *
 *   ngAfterViewInit() {
 *     fadeIn(this.myElement.nativeElement);
 *   }
 */

/** Fade in an element */
export function fadeIn(el: Element | string, duration = 0.6, delay = 0): gsap.core.Tween {
  return gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration, delay, ease: 'power2.out' });
}

/** Slide up and fade in */
export function slideUp(el: Element | string, duration = 0.7, delay = 0): gsap.core.Tween {
  return gsap.fromTo(
    el,
    { opacity: 0, y: 40 },
    { opacity: 1, y: 0, duration, delay, ease: 'power3.out' }
  );
}

/** Slide in from the left */
export function slideInLeft(el: Element | string, duration = 0.7, delay = 0): gsap.core.Tween {
  return gsap.fromTo(
    el,
    { opacity: 0, x: -60 },
    { opacity: 1, x: 0, duration, delay, ease: 'power3.out' }
  );
}

/** Stagger animate a list of elements */
export function staggerIn(
  els: Element[] | string,
  stagger = 0.1,
  duration = 0.6
): gsap.core.Tween {
  return gsap.fromTo(
    els,
    { opacity: 0, y: 20 },
    { opacity: 1, y: 0, duration, stagger, ease: 'power2.out' }
  );
}

export { gsap, ScrollTrigger };
