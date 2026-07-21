import { Routes } from '@angular/router';
import { AuthLayoutComponent } from './auth-layout/auth-layout.component';
import { guestChildGuard } from '@core/guards/guest.guard';

export const authRoutes: Routes = [
  {
    // Standalone full-page success/error — intentionally outside AuthLayout
    path: 'email-confirmed',
    loadComponent: () =>
      import('./email-confirmed/email-confirmed.component').then(
        (m) => m.EmailConfirmedComponent
      ),
  },
  {
    path: '',
    component: AuthLayoutComponent,
    canActivateChild: [guestChildGuard],
    children: [
      {
        path: 'login',
        loadComponent: () =>
          import('./login/login.component').then((m) => m.LoginComponent),
      },
      {
        path: 'register',
        loadComponent: () =>
          import('./register/register.component').then(
            (m) => m.RegisterComponent
          ),
      },
      {
        path: 'check-email',
        loadComponent: () =>
          import('./check-email/check-email.component').then(
            (m) => m.CheckEmailComponent
          ),
      },
      {
        path: 'forgot-password',
        loadComponent: () =>
          import('./forgot-password/forgot-password.component').then(
            (m) => m.ForgotPasswordComponent
          ),
      },
      {
        path: 'reset-password',
        loadComponent: () =>
          import('./reset-password/reset-password.component').then(
            (m) => m.ResetPasswordComponent
          ),
      },
      {
        path: '',
        redirectTo: 'login',
        pathMatch: 'full',
      },
    ],
  },
];
