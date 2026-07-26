import { Component, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterOutlet, RouterLink, NavigationEnd } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs/operators';
import { ThemeService } from '@core/services/theme.service';
import { PlanWizardStateService } from '../../services/plan-wizard-state.service';
import { trigger, transition, style, query, animate, group } from '@angular/animations';
import { CustomGoalDialogComponent } from '../custom-goal-dialog/custom-goal-dialog.component';
import { PlanScheduleGuidanceComponent } from '../plan-schedule-guidance/plan-schedule-guidance.component';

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
  imports: [CommonModule, RouterOutlet, RouterLink, CustomGoalDialogComponent, PlanScheduleGuidanceComponent],
  templateUrl: './plan-wizard-shell.component.html',
  styleUrl: './plan-wizard-shell.component.css',
  animations: [slideInAnimation]
})
export class PlanWizardShellComponent {
  readonly router = inject(Router);
  readonly themeService = inject(ThemeService);
  readonly stateService = inject(PlanWizardStateService);
  readonly currentYear = new Date().getFullYear();

  // Get current active route name
  private readonly routerEvents = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url)
    ),
    { initialValue: this.router.url }
  );

  // Compute active step index for animations and stepper styling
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

  // Calculate status of the four step markers
  // Status: 'completed' | 'current' | 'upcoming'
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

  // Check if back button is visible (visible on steps 2, 3, 4)
  readonly canGoBack = computed(() => {
    return this.currentRouteName() !== 'goal';
  });

  // Handle back button click
  goBack() {
    const current = this.currentRouteName();
    if (current === 'rhythm') {
      this.router.navigate(['/plans/create/goal']);
    } else if (current === 'pace') {
      this.router.navigate(['/plans/create/rhythm']);
    } else if (current === 'previous-memorization') {
      if (this.stateService.draft().goal === 'review-only') {
        this.router.navigate(['/plans/create/goal']);
      } else {
        this.router.navigate(['/plans/create/pace']);
      }
    }
  }
}
