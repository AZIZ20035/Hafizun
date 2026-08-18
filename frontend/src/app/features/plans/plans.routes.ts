import { Routes } from '@angular/router';
import { PlanWizardShellComponent } from './components/plan-wizard-shell/plan-wizard-shell.component';

const wizardChildren = [
  {
    path: 'goal',
    loadComponent: () =>
      import('./components/goal-selection/goal-selection.component').then(
        (m) => m.GoalSelectionComponent
      ),
  },
  {
    path: 'rhythm',
    loadComponent: () =>
      import('./components/weekly-rhythm/weekly-rhythm.component').then(
        (m) => m.WeeklyRhythmComponent
      ),
  },
  {
    path: 'pace',
    loadComponent: () =>
      import('./components/session-pace/session-pace.component').then(
        (m) => m.SessionPaceComponent
      ),
  },
  {
    path: 'previous-memorization',
    loadComponent: () =>
      import(
        './components/previous-memorization/previous-memorization.component'
      ).then((m) => m.PreviousMemorizationComponent),
  },
  {
    path: '',
    redirectTo: 'goal',
    pathMatch: 'full' as const,
  },
];

export const plansRoutes: Routes = [
  {
    path: 'create',
    component: PlanWizardShellComponent,
    children: wizardChildren,
  },
  {
    path: 'edit/:planId',
    component: PlanWizardShellComponent,
    children: wizardChildren,
  },
  {
    path: ':planId/sessions/:sessionId',
    redirectTo: (route) => `/app/plans/${route.params['planId']}/sessions/${route.params['sessionId']}`,
  },
  {
    path: ':planId/review-tasks/:taskId',
    redirectTo: (route) => `/app/plans/${route.params['planId']}/review-tasks/${route.params['taskId']}`,
  },
  {
    path: ':planId',
    redirectTo: (route) => `/app/plans/${route.params['planId']}`,
  },
  {
    path: '',
    redirectTo: '/app/plans',
    pathMatch: 'full',
  },
];
