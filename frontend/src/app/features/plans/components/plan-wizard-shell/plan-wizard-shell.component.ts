import { Component, OnInit, AfterViewInit, OnDestroy, inject, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterOutlet, RouterLink, NavigationEnd, ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs/operators';
import { Subscription } from 'rxjs';
import { ThemeService } from '@core/services/theme.service';
import { AuthService } from '@core/services/auth.service';
import { OnboardingService } from '@features/onboarding/services/onboarding.service';
import { OnboardingTourOverlayComponent } from '@features/onboarding/components/onboarding-tour-overlay/onboarding-tour-overlay.component';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';
import { PlanService } from '../../services/plan.service';
import { trigger, transition, style, query, animate, group } from '@angular/animations';
import { CustomGoalDialogComponent } from '../custom-goal-dialog/custom-goal-dialog.component';
import { PlanPreviewCardComponent } from '../plan-preview-card/plan-preview-card.component';

export const slideInAnimation = trigger('routeAnimations', [
  transition(':increment', [
    style({ position: 'relative' }),
    query(':enter, :leave', [
      style({
        position: 'absolute',
        top: 0,
        right: 0,
        width: '100%',
        opacity: 0,
        zIndex: 2
      })
    ], { optional: true }),
    query(':enter', [
      style({ transform: 'translateX(-30px)', opacity: 0 })
    ], { optional: true }),
    group([
      query(':leave', [
        animate('220ms ease-out', style({ transform: 'translateX(30px)', opacity: 0 }))
      ], { optional: true }),
      query(':enter', [
        animate('220ms ease-out', style({ transform: 'translateX(0)', opacity: 1 }))
      ], { optional: true })
    ])
  ]),
  transition(':decrement', [
    style({ position: 'relative' }),
    query(':enter, :leave', [
      style({
        position: 'absolute',
        top: 0,
        right: 0,
        width: '100%',
        opacity: 0,
        zIndex: 2
      })
    ], { optional: true }),
    query(':enter', [
      style({ transform: 'translateX(30px)', opacity: 0 })
    ], { optional: true }),
    group([
      query(':leave', [
        animate('220ms ease-out', style({ transform: 'translateX(-30px)', opacity: 0 }))
      ], { optional: true }),
      query(':enter', [
        animate('220ms ease-out', style({ transform: 'translateX(0)', opacity: 1 }))
      ], { optional: true })
    ])
  ])
]);

@Component({
  selector: 'app-plan-wizard-shell',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    CustomGoalDialogComponent,
    PlanPreviewCardComponent,
    OnboardingTourOverlayComponent,
  ],
  templateUrl: './plan-wizard-shell.component.html',
  styleUrl: './plan-wizard-shell.component.css',
  animations: [slideInAnimation]
})
export class PlanWizardShellComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly router = inject(Router);
  readonly themeService = inject(ThemeService);
  readonly stateService = inject(PlanWizardStateService);
  private readonly onboarding = inject(OnboardingService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly planService = inject(PlanService);
  readonly currentYear = new Date().getFullYear();

  private navSub?: Subscription;
  private tourStarted = false;
  readonly showLeaveConfirm = signal(false);

  ngOnInit(): void {
    const planId = this.route.snapshot.paramMap.get('planId');
    if (planId) {
      this.loadPlanForEditing(planId);
    } else {
      this.stateService.mode.set('create');
      this.stateService.editingPlanId.set(null);
    }
  }

  private loadPlanForEditing(id: string): void {
    this.planService.getPlanById(id).subscribe({
      next: (res) => {
        const isSuccess = res.isSuccess ?? res.success;
        if (isSuccess && res.data) {
          this.stateService.initializeFromExistingPlan(res.data);
        } else {
          console.error('Failed to load plan for editing:', res.message);
          this.router.navigate(['/app/plans']);
        }
      },
      error: (err) => {
        console.error('Error fetching plan for editing:', err);
        this.router.navigate(['/app/plans']);
      }
    });
  }

  private readonly routerEvents = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url)
    ),
    { initialValue: this.router.url }
  );

  readonly currentRouteName = computed(() => {
    const url = this.routerEvents();
    if (url.includes('/previous-memorization')) return 'previous-memorization';
    if (url.includes('/pace')) return 'pace';
    if (url.includes('/rhythm')) return 'rhythm';
    return 'goal';
  });

  readonly routeAnimationValue = computed(() => {
    switch (this.currentRouteName()) {
      case 'goal':
        return 1;
      case 'rhythm':
        return 2;
      case 'pace':
        return 3;
      case 'previous-memorization':
        return 4;
      default:
        return 1;
    }
  });

  readonly step1Status = computed<'completed' | 'current' | 'upcoming'>(() => {
    const routeName = this.currentRouteName();
    if (routeName === 'goal') return 'current';
    return 'completed';
  });

  readonly step2Status = computed<'completed' | 'current' | 'upcoming'>(() => {
    const routeName = this.currentRouteName();
    if (routeName === 'goal') return 'upcoming';
    if (routeName === 'rhythm') return 'current';
    return 'completed';
  });

  readonly step3Status = computed<'completed' | 'current' | 'upcoming'>(() => {
    const routeName = this.currentRouteName();
    if (routeName === 'goal' || routeName === 'rhythm') return 'upcoming';
    if (routeName === 'pace') return 'current';
    return 'completed';
  });

  readonly step4Status = computed<'completed' | 'current' | 'upcoming'>(() => {
    const routeName = this.currentRouteName();
    if (routeName === 'previous-memorization') return 'current';
    return 'upcoming';
  });

  ngAfterViewInit(): void {
    this.navSub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(() => this.tryStartPlanTour());

    this.tryStartPlanTour();
  }

  ngOnDestroy(): void {
    this.navSub?.unsubscribe();
    if (this.onboarding.tourKind() === 'plan-wizard' && this.onboarding.isTourActive()) {
      this.onboarding.stopTour();
    }
  }

  requestLeaveToHome(): void {
    if (this.stateService.hasDraftProgress()) {
      this.showLeaveConfirm.set(true);
      return;
    }
    this.leaveToHome();
  }

  cancelLeave(): void {
    this.showLeaveConfirm.set(false);
  }

  confirmLeaveAndDiscard(): void {
    this.showLeaveConfirm.set(false);
    this.stateService.resetWizard();
    this.leaveToHome();
  }

  private leaveToHome(): void {
    if (this.stateService.mode() === 'edit' && this.stateService.editingPlanId()) {
      this.router.navigate(['/app/plans', this.stateService.editingPlanId()]);
    } else {
      this.router.navigate(['/app/plans']);
    }
  }

  private tryStartPlanTour(): void {
    if (this.onboarding.isTourActive()) return;

    const pending = this.onboarding.consumePendingTour('plan-wizard');
    const userId = this.auth.currentUser()?.id;
    const auto = !this.tourStarted && this.onboarding.shouldAutoShow(userId, 'plan-wizard');

    if (!pending && !auto) return;

    this.tourStarted = true;
    // Wait for goal step + preview to paint before measuring targets
    setTimeout(() => this.onboarding.startTour('plan-wizard'), 220);
  }
}
