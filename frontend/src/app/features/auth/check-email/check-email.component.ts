import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '@core/services/auth.service';
import { TokenService } from '@core/services/token.service';
import { ThemeService } from '@core/services/theme.service';
import { ToastService } from '@core/services/toast.service';
import { HttpErrorResponse } from '@angular/common/http';

@Component({
  selector: 'app-check-email',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './check-email.component.html',
  styleUrl: './check-email.component.css',
})
export class CheckEmailComponent implements OnInit, OnDestroy {
  readonly themeService = inject(ThemeService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly tokenService = inject(TokenService);
  private readonly toast = inject(ToastService);

  email = signal<string>('');
  isResending = signal<boolean>(false);
  resendCooldownSec = signal<number>(0);
  private cooldownTimer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    if (this.authService.isLoggedIn() || this.tokenService.hasTokens()) {
      this.router.navigate(['/app/today']);
      return;
    }

    const currentNav = this.router.getCurrentNavigation();
    const hasAllowedState =
      currentNav?.extras?.state?.['allowedCheckEmail'] === true ||
      (typeof history !== 'undefined' && history.state?.['allowedCheckEmail'] === true);

    const hasAllowedSession =
      typeof window !== 'undefined' &&
      sessionStorage.getItem('check_email_authorized') === 'true';

    if (!hasAllowedState && !hasAllowedSession) {
      this.router.navigate(['/auth/login']);
      return;
    }

    let email = this.route.snapshot.queryParamMap.get('email')?.trim() || '';
    if (!email) {
      email = localStorage.getItem('pending_confirmation_email')?.trim() ||
              sessionStorage.getItem('pending_confirmation_email')?.trim() || '';
    }
    if (!email) {
      this.router.navigate(['/auth/register']);
      return;
    }
    localStorage.setItem('pending_confirmation_email', email);
    this.email.set(email);
  }

  resend(): void {
    if (this.isResending() || this.resendCooldownSec() > 0) return;

    this.isResending.set(true);
    this.authService.resendConfirmationEmail(this.email()).subscribe({
      next: () => {
        this.isResending.set(false);
        this.toast.success('تم إرسال رسالة التأكيد مرة أخرى. تحقق من بريدك.');
        this.startCooldown(60);
      },
      error: (err: HttpErrorResponse) => {
        this.isResending.set(false);
        const message =
          err.error?.message ||
          'تعذر إعادة إرسال الرسالة. حاول مرة أخرى بعد قليل.';
        this.toast.error(message);
      },
    });
  }

  private startCooldown(seconds: number): void {
    if (this.cooldownTimer) clearInterval(this.cooldownTimer);
    this.resendCooldownSec.set(seconds);
    this.cooldownTimer = setInterval(() => {
      const next = this.resendCooldownSec() - 1;
      if (next <= 0) {
        this.resendCooldownSec.set(0);
        if (this.cooldownTimer) {
          clearInterval(this.cooldownTimer);
          this.cooldownTimer = null;
        }
        return;
      }
      this.resendCooldownSec.set(next);
    }, 1000);
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('check_email_authorized');
    }
    if (this.cooldownTimer) {
      clearInterval(this.cooldownTimer);
      this.cooldownTimer = null;
    }
  }
}
