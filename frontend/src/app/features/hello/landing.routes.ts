import { Routes } from '@angular/router';

export const landingRoutes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./landing.component').then((m) => m.LandingComponent),
  },
  {
    path: 'faq',
    loadComponent: () =>
      import('./faq/faq.component').then((m) => m.FaqComponent),
  },
  {
    path: 'how-it-works',
    loadComponent: () =>
      import('./how-it-works/how-it-works.component').then((m) => m.HowItWorksComponent),
  },
];
