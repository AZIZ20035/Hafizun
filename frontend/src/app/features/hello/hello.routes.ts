import { Routes } from '@angular/router';

export const helloRoutes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./hello.component').then((m) => m.HelloComponent),
  },
];
