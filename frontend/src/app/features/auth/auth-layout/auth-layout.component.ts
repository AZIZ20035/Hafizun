import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs/operators';
import { ThemeService } from '@core/services/theme.service';

@Component({
  selector: 'app-auth-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink],
  templateUrl: './auth-layout.component.html',
  styleUrl: './auth-layout.component.css',
})
export class AuthLayoutComponent {
  readonly themeService = inject(ThemeService);
  private readonly router = inject(Router);
  readonly currentYear = new Date().getFullYear();

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url)
    ),
    { initialValue: this.router.url }
  );

  readonly isRegisterPage = computed(() => (this.url() ?? '').includes('/auth/register'));
  readonly isLoginPage = computed(() => (this.url() ?? '').includes('/auth/login'));
  readonly isCheckEmailPage = computed(() => (this.url() ?? '').includes('/auth/check-email'));
  readonly isForgotPasswordPage = computed(() => (this.url() ?? '').includes('/auth/forgot-password'));
  readonly isResetPasswordPage = computed(() => (this.url() ?? '').includes('/auth/reset-password'));
  readonly isAuthFormPage = computed(
    () => this.isRegisterPage() || this.isLoginPage() || this.isCheckEmailPage() || this.isForgotPasswordPage() || this.isResetPasswordPage()
  );
}
