import { Routes } from '@angular/router';
import { DashboardLayoutComponent } from './core/layout/dashboard-layout/dashboard-layout.component';
import { authGuard, authChildGuard, authMatchGuard } from './core/guards/auth.guard';
import { planContextGuard, planContextChildGuard } from './core/guards/plan-context.guard';

export const routes: Routes = [
  {
    path: '',
    loadChildren: () =>
      import('./features/hello/landing.routes').then((m) => m.landingRoutes),
  },
  {
    path: 'auth',
    loadChildren: () =>
      import('./features/auth/auth.routes').then((m) => m.authRoutes),
  },
  {
    path: 'plans',
    canMatch: [authMatchGuard],
    loadChildren: () =>
      import('./features/plans/plans.routes').then((m) => m.plansRoutes),
  },
  {
    // One-time post-login plan gate (no dashboard chrome)
    path: 'app/select-plan',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/select-plan/select-plan.component').then((m) => m.SelectPlanComponent),
  },
  {
    path: 'app/no-plans',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/no-plans/no-plans.component').then((m) => m.NoPlansComponent),
  },
  {
    // Fullscreen recitation portal (no dashboard chrome) — F11-style immersion
    path: 'session',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/tarteel/tarteel.component').then((m) => m.TarteelComponent),
  },
  {
    path: 'app',
    component: DashboardLayoutComponent,
    canActivate: [authGuard, planContextGuard],
    canActivateChild: [authChildGuard, planContextChildGuard],
    children: [
      {
        path: 'today',
        loadComponent: () => import('./features/today/today.component').then(m => m.TodayComponent)
      },
      {
        path: 'plans',
        loadComponent: () => import('./features/plans/plans.component').then(m => m.PlansComponent)
      },
      {
        path: 'plans/:planId',
        loadComponent: () => import('./features/plans/plan-details/plan-details.component').then(m => m.PlanDetailsComponent)
      },
      {
        path: 'plans/:planId/sessions/:sessionId',
        loadComponent: () => import('./features/plans/session-details/session-details.component').then(m => m.SessionDetailsComponent)
      },
      {
        path: 'plans/:planId/review-tasks/:taskId',
        loadComponent: () => import('./features/plans/review-task-details/review-task-details.component').then(m => m.ReviewTaskDetailsComponent)
        path: 'plans/:planId/reflection-report',
        loadComponent: () => import('./features/plans/reflection-report/reflection-report.component').then(m => m.ReflectionReportComponent)
      },
      {
        path: 'plans/:planId/focus-areas',
        loadComponent: () => import('./features/plans/focus-areas/focus-areas.component').then(m => m.FocusAreasComponent)
      },
      {
        path: 'plans/:planId/sessions-history',
        loadComponent: () => import('./features/plans/sessions-history/sessions-history.component').then(m => m.SessionsHistoryComponent)
      },
      {
        path: 'manage-plans',
        loadComponent: () => import('./features/manage-plans/manage-plans.component').then(m => m.ManagePlansComponent)
      },
      {
        path: 'tarteel',
        redirectTo: '/app/session-setup',
        pathMatch: 'full',
      },
      {
        path: 'progress',
        loadComponent: () => import('./features/plans/reflection-report/reflection-report.component').then(m => m.ReflectionReportComponent)
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile.component').then(m => m.ProfileComponent)
      },
      {
        path: 'guide',
        loadComponent: () =>
          import('./features/onboarding/onboarding.component').then((m) => m.OnboardingComponent),
      },
      {
        path: 'session-setup',
        loadComponent: () => import('./features/session-setup/session-setup.component').then(m => m.SessionSetupComponent)
      },
      {
        path: 'session-summary',
        loadComponent: () => import('./features/session-summary/session-summary.component').then(m => m.SessionSummaryComponent)
      },
      {
        path: 'faq',
        loadComponent: () => import('./features/internal-faq/internal-faq.component').then(m => m.InternalFaqComponent)
      },
      {
        path: '',
        redirectTo: 'today',
        pathMatch: 'full'
      }
    ]
  },
  {
    path: 'server-error',
    loadComponent: () =>
      import('./features/server-error/server-error.component').then(
        (m) => m.ServerErrorComponent
      ),
  },
  {
    path: 'maintenance',
    loadComponent: () =>
      import('./features/maintenance/maintenance.component').then(
        (m) => m.MaintenanceComponent
      ),
  },
  {
    path: 'not-found',
    loadComponent: () =>
      import('./features/not-found/not-found.component').then(
        (m) => m.NotFoundComponent
      ),
  },
  {
    path: '**',
    loadComponent: () =>
      import('./features/not-found/not-found.component').then(
        (m) => m.NotFoundComponent
      ),
  },
];
