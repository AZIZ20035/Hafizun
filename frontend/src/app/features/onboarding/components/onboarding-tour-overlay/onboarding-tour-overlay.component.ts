import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '@core/services/auth.service';
import { ThemeService } from '@core/services/theme.service';
import { OnboardingService } from '../../services/onboarding.service';
import { TourArrowSide, TourStep } from '../../models/onboarding.models';

interface SpotRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const TARGET_CLASS = 'tour-target-active';

@Component({
  selector: 'app-onboarding-tour-overlay',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './onboarding-tour-overlay.component.html',
  styleUrl: './onboarding-tour-overlay.component.css',
})
export class OnboardingTourOverlayComponent implements OnDestroy {
  @ViewChild('tooltipEl') tooltipEl?: ElementRef<HTMLElement>;

  readonly themeService = inject(ThemeService);
  private readonly onboarding = inject(OnboardingService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly isActive = this.onboarding.isTourActive;
  readonly step = this.onboarding.currentStep;
  readonly stepIndex = this.onboarding.currentStepIndex;
  readonly tourKind = this.onboarding.tourKind;

  readonly isPlanWizardTour = computed(() => this.tourKind() === 'plan-wizard');

  readonly spot = signal<SpotRect | null>(null);
  readonly tooltipStyle = signal<Record<string, string>>({});
  readonly arrowSide = signal<TourArrowSide>('none');
  readonly isSheet = signal(false);

  /** Even-odd clip: full viewport minus the spotlight rectangle (no panel seams). */
  readonly dimClipPath = computed(() => {
    const hole = this.spot();
    if (!hole || typeof window === 'undefined') return 'none';
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const l = Math.round(hole.left);
    const t = Math.round(hole.top);
    const r = Math.round(hole.left + hole.width);
    const b = Math.round(hole.top + hole.height);
    return `path(evenodd, "M0 0H${vw}V${vh}H0Z M${l} ${t}H${r}V${b}H${l}Z")`;
  });

  readonly isCentered = computed(() => {
    const s = this.step();
    return !s?.selectors?.length || s.placement === 'center' || !!s?.isFinal;
  });

  readonly progress = computed(() => {
    if (!this.isActive()) return { current: 0, total: 0 };
    // Re-read when step changes
    this.stepIndex();
    return this.onboarding.getVisibleProgress();
  });

  readonly canGoBack = computed(() => {
    this.stepIndex();
    return this.onboarding.canGoBack();
  });

  readonly progressDots = computed(() => {
    const { current, total } = this.progress();
    return Array.from({ length: total }, (_, i) => ({
      index: i,
      active: i === current - 1,
      done: i < current - 1,
    }));
  });

  private skipGuard = 0;
  private highlightedEl: HTMLElement | null = null;
  private measureToken = 0;

  constructor() {
    effect(() => {
      const active = this.isActive();
      const step = this.step();
      if (!active || !step) {
        this.clearHighlight();
        this.spot.set(null);
        this.skipGuard = 0;
        this.isSheet.set(false);
        this.arrowSide.set('none');
        return;
      }
      const token = ++this.measureToken;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (token === this.measureToken) this.measure(step);
        });
      });
    }, { allowSignalWrites: true });
  }

  ngOnDestroy(): void {
    this.clearHighlight();
    if (this.isActive()) {
      document.body.classList.remove('tour-active');
    }
  }

  @HostListener('window:resize')
  onResize(): void {
    const step = this.step();
    if (this.isActive() && step) this.measure(step);
  }

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.isActive()) this.skip();
  }

  next(): void {
    const step = this.step();
    if (step?.isFinal) {
      if (this.isPlanWizardTour()) {
        this.finishPlanWizard();
      } else {
        this.finishExplore();
      }
      return;
    }
    this.onboarding.next();
  }

  back(): void {
    this.onboarding.back();
  }

  skip(): void {
    this.completeAndStop();
    if (!this.isPlanWizardTour()) {
      this.router.navigateByUrl('/app/today');
    }
  }

  finishExplore(): void {
    this.completeAndStop();
    this.router.navigateByUrl('/app/today');
  }

  finishCreatePlan(): void {
    this.completeAndStop();
    this.onboarding.requestTour('plan-wizard');
    this.router.navigateByUrl('/plans/create/goal');
  }

  finishPlanWizard(): void {
    this.completeAndStop();
  }

  private completeAndStop(): void {
    const userId = this.auth.currentUser()?.id;
    if (userId) this.onboarding.markCompleted(userId, this.onboarding.tourKind());
    this.clearHighlight();
    this.onboarding.finish();
  }

  private measure(step: TourStep): void {
    if (!step.selectors?.length || step.placement === 'center' || step.isFinal) {
      this.clearHighlight();
      this.spot.set(null);
      this.isSheet.set(false);
      this.arrowSide.set('none');
      this.tooltipStyle.set({});
      return;
    }

    const el = this.onboarding.findVisibleTarget(step.selectors);
    if (!el) {
      if (this.skipGuard++ < 12) {
        this.onboarding.next();
      }
      return;
    }

    this.skipGuard = 0;
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    // Re-measure after layout settles from scroll
    const rect = el.getBoundingClientRect();
    this.applyHighlight(el);

    const pad = 8;
    const spot: SpotRect = {
      top: Math.max(0, rect.top - pad),
      left: Math.max(0, rect.left - pad),
      width: rect.width + pad * 2,
      height: rect.height + pad * 2,
    };
    this.spot.set(spot);
    this.positionTooltip(spot);

    // Re-clamp after tooltip paints with real height
    requestAnimationFrame(() => {
      const fresh = el.getBoundingClientRect();
      const nextSpot: SpotRect = {
        top: Math.max(0, fresh.top - pad),
        left: Math.max(0, fresh.left - pad),
        width: fresh.width + pad * 2,
        height: fresh.height + pad * 2,
      };
      this.spot.set(nextSpot);
      this.refineTooltipPosition(nextSpot);
    });
  }

  private positionTooltip(spot: SpotRect): void {
    const margin = 16;
    const gap = 18;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobile = vw < 768;

    if (isMobile) {
      this.isSheet.set(true);
      this.arrowSide.set('none');
      this.tooltipStyle.set({
        left: `${margin}px`,
        right: `${margin}px`,
        bottom: `calc(5.5rem + env(safe-area-inset-bottom, 0px))`,
        top: 'auto',
        width: 'auto',
        transform: 'none',
      });
      return;
    }

    this.isSheet.set(false);
    const tipW = Math.min(360, vw - margin * 2);
    const tipH = this.tooltipEl?.nativeElement?.offsetHeight || 210;
    const cx = spot.left + spot.width / 2;
    const cy = spot.top + spot.height / 2;

    let top: number;
    let left: number;
    let side: TourArrowSide;

    // Sidebar (RTL right edge) → card to the left of target
    if (spot.left + spot.width > vw * 0.72) {
      side = 'right';
      left = spot.left - gap - tipW;
      top = cy - tipH / 2;
    }
    // Target low on screen (near bottom) → card above
    else if (spot.top + spot.height > vh - 120) {
      side = 'bottom';
      left = cx - tipW / 2;
      top = spot.top - gap - tipH;
    }
    // Target near top → card below
    else if (spot.top < 100) {
      side = 'top';
      left = cx - tipW / 2;
      top = spot.top + spot.height + gap;
    }
    // Default: prefer side with more space
    else if (cx > vw / 2) {
      side = 'right';
      left = spot.left - gap - tipW;
      top = cy - tipH / 2;
    } else {
      side = 'left';
      left = spot.left + spot.width + gap;
      top = cy - tipH / 2;
    }

    left = Math.max(margin, Math.min(left, vw - tipW - margin));
    top = Math.max(margin, Math.min(top, vh - tipH - margin));

    this.arrowSide.set(side);
    this.tooltipStyle.set({
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`,
      width: `${tipW}px`,
      bottom: 'auto',
      right: 'auto',
      transform: 'none',
    });
  }

  private refineTooltipPosition(spot: SpotRect): void {
    if (this.isSheet() || this.isCentered()) return;
    this.positionTooltip(spot);
  }

  private applyHighlight(el: HTMLElement): void {
    if (this.highlightedEl === el) return;
    this.clearHighlight();
    el.classList.add(TARGET_CLASS);
    this.highlightedEl = el;
  }

  private clearHighlight(): void {
    if (this.highlightedEl) {
      this.highlightedEl.classList.remove(TARGET_CLASS);
      this.highlightedEl = null;
    }
    document.querySelectorAll(`.${TARGET_CLASS}`).forEach((n) => n.classList.remove(TARGET_CLASS));
  }
}
