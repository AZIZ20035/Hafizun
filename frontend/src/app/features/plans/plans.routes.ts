import { Routes } from '@angular/router';
import { PlanWizardShellComponent } from './components/plan-wizard-shell/plan-wizard-shell.component';

export const plansRoutes: Routes = [
  /*{
    path: '',
    redirectTo: 'create',
    pathMatch: 'full'
  },*/
  {
    path: 'create',
    component: PlanWizardShellComponent,
    children: [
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
        pathMatch: 'full',
      },
    ],
  },
];
