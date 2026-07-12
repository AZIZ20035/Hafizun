import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadChildren: () =>
      import('./features/hello/hello.routes').then((m) => m.helloRoutes),
  },
  // Add your feature routes below:
  // {
  //   path: 'dashboard',
  //   canActivate: [authGuard],
  //   loadChildren: () => import('./features/dashboard/dashboard.routes').then(m => m.dashboardRoutes),
  // },
  {
    path: '**',
    redirectTo: '',
  },
];
