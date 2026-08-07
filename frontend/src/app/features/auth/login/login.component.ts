import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, Router, ActivatedRoute } from '@angular/router';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { AuthService } from '@core/services/auth.service';
import { TokenService } from '@core/services/token.service';
import { ThemeService } from '@core/services/theme.service';
import { ToastService } from '@core/services/toast.service';
import { OnboardingService } from '@features/onboarding/services/onboarding.service';
import { ActivePlanService } from '@core/services/active-plan.service';
import { HttpErrorResponse } from '@angular/common/http';
import { ErrorCode, ApiResponse, LoginResponse } from '@shared/models/auth.model';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, RouterLink, ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
})
export class LoginComponent implements OnInit {
  readonly themeService = inject(ThemeService);
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly tokenService = inject(TokenService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly onboardingService = inject(OnboardingService);
  private readonly activePlan = inject(ActivePlanService);

  showPassword = signal<boolean>(false);
  isLoading = signal<boolean>(false);
  isGoogleLoading = signal<boolean>(false);
  errorMessage = signal<string>('');

  /** Either auth action in progress — disables both buttons. */
  readonly isBusy = computed(() => this.isLoading() || this.isGoogleLoading());

  loginForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
    rememberMe: [false],
  });

  ngOnInit(): void {
    if (this.authService.isLoggedIn() || this.tokenService.hasTokens()) {
      this.router.navigate(['/app/today']);
      return;
    }
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('check_email_authorized');
    }

    const code = this.route.snapshot.queryParamMap.get('code');
    const hasCodeParam = this.route.snapshot.queryParamMap.has('code');

    if (hasCodeParam) {
      if (!code) {
        this.errorMessage.set('كود التحقق الخاص بـ Google غير صالح أو مفقود.');
        this.clearQueryParams(['code']);
        return;
      }
      this.processGoogleCallback(code);
      return;
    }

    const errors = this.route.snapshot.queryParamMap.get('errors');
    if (errors) {
      this.errorMessage.set(this.translateErrorToArabic(errors));
      this.clearQueryParams(['errors']);
    }
  }

  private processGoogleCallback(code: string): void {
    this.isGoogleLoading.set(true);
    this.errorMessage.set('');

    this.authService.exchangeGoogleCode(code).subscribe({
      next: (res: LoginResponse) => {
        this.isGoogleLoading.set(false);
        if (res && (res.isSuccess === false || res.success === false)) {
          const errCodeNum = Number(res.errorCode);
          if (errCodeNum === ErrorCode.InternalServerError) {
            this.router.navigate(['/server-error']);
            return;
          }
          if (errCodeNum === ErrorCode.ServiceUnavailable) {
            this.router.navigate(['/maintenance']);
            return;
          }
          if (errCodeNum === ErrorCode.NotFound) {
            this.router.navigate(['/not-found']);
            return;
          }
          this.errorMessage.set(res.message || 'فشل تسجيل الدخول باستخدام Google');
          this.clearQueryParams(['code']);
          return;
        }
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') || '/app/today';
        void this.navigateAfterAuth(returnUrl);
      },
      error: (err: HttpErrorResponse) => {
        this.isGoogleLoading.set(false);
        const status = err.status;
        const code = Number(err.error?.errorCode);
        if (status === 500 || code === ErrorCode.InternalServerError) {
          this.router.navigate(['/server-error']);
          return;
        }
        if (status === 503 || status === 0 || code === ErrorCode.ServiceUnavailable) {
          this.router.navigate(['/maintenance']);
          return;
        }
        if (status === 404 || code === ErrorCode.NotFound) {
          this.router.navigate(['/not-found']);
          return;
        }
        const errorMsg = err.error?.message || err.message || 'فشل تسجيل الدخول باستخدام Google';
        this.errorMessage.set(errorMsg);
        this.clearQueryParams(['code']);
      },
    });
  }

  /** Sync onboarding + one-time plan pick for this login, then enter the app. */
  private async navigateAfterAuth(returnUrl: string): Promise<void> {
    const userId = this.authService.currentUser()?.id;
    if (userId) {
      await this.onboardingService.syncFromApi(userId);
    }

    this.activePlan.beginLoginGate();
    const planState = await this.activePlan.resolveContext(true);
    if (planState === 'no-plans') {
      await this.router.navigateByUrl('/app/no-plans');
      return;
    }
    if (planState === 'select') {
      await this.router.navigateByUrl('/app/select-plan');
      return;
    }

    if (this.onboardingService.shouldAutoShow(userId)) {
      this.onboardingService.requestTour();
      await this.router.navigateByUrl('/app/today');
      return;
    }
    await this.router.navigateByUrl(returnUrl || '/app/today');
  }

  private translateErrorToArabic(engError: string): string {
    if (!engError) return '';

    if (/[\u0600-\u06FF]/.test(engError)) {
      return engError;
    }

    const lower = engError.toLowerCase();

    const emailNotFoundMatch = engError.match(/User with email\s+([^\s]+)\s+not found/i);
    if (emailNotFoundMatch && emailNotFoundMatch[1]) {
      return `المستخدم صاحب البريد الإلكتروني ${emailNotFoundMatch[1]} غير موجود.`;
    }

    if (lower.includes('not found')) {
      return 'المستخدم غير موجود.';
    }
    if (lower.includes('email') && (lower.includes('not confirmed') || lower.includes('not verified'))) {
      return 'يرجى تأكيد البريد الإلكتروني قبل تسجيل الدخول.';
    }
    if (lower.includes('invalid credentials') || lower.includes('incorrect password')) {
      return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
    }
    if (lower.includes('locked out') || lower.includes('account locked')) {
      return 'تم قفل الحساب مؤقتاً لتكرار محاولات الدخول الخاطئة.';
    }
    if (lower.includes('cancelled') || lower.includes('canceled')) {
      return 'تم إلغاء عملية تسجيل الدخول.';
    }

    return 'حدث خطأ أثناء عملية التحقق. يرجى المحاولة مرة أخرى.';
  }

  private clearQueryParams(keys: string[]): void {
    this.router.navigate([], {
      queryParams: {
        ...keys.reduce((acc, key) => ({ ...acc, [key]: null }), {}),
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
  }

  onSubmit(): void {
    if (this.isBusy()) return;
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set('');

    const credentials = {
      ...this.loginForm.value,
      rememberMe: Boolean(this.loginForm.value.rememberMe),
    };

    this.authService.login(credentials).subscribe({
      next: (res: any) => {
        this.isLoading.set(false);
        const isSuccess = res?.success ?? res?.isSuccess;
        if (res && isSuccess === false) {
          const errCodeNum = Number(res.errorCode);
          if (errCodeNum === ErrorCode.InternalServerError) {
            this.router.navigate(['/server-error']);
            return;
          }
          if (errCodeNum === ErrorCode.ServiceUnavailable) {
            this.router.navigate(['/maintenance']);
            return;
          }
          if (errCodeNum === ErrorCode.NotFound) {
            this.router.navigate(['/not-found']);
            return;
          }
          if (this.handleUnconfirmedEmail(res, credentials.email)) {
            return;
          }
          this.errorMessage.set(this.getArabicErrorMessage(res));
          return;
        }
        localStorage.removeItem('pending_confirmation_email');
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') || '/app/today';
        void this.navigateAfterAuth(returnUrl);
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        const status = err.status;
        const code = Number(err.error?.errorCode);
        if (status === 500 || code === ErrorCode.InternalServerError) {
          this.router.navigate(['/server-error']);
          return;
        }
        if (status === 503 || status === 0 || code === ErrorCode.ServiceUnavailable) {
          this.router.navigate(['/maintenance']);
          return;
        }
        if (status === 404 || code === ErrorCode.NotFound) {
          this.router.navigate(['/not-found']);
          return;
        }
        if (this.handleUnconfirmedEmail(err.error, credentials.email)) {
          return;
        }
        this.errorMessage.set(this.getArabicErrorMessage(err.error, err.status));
      },
    });
  }

  /** Show toast (not banner) for unconfirmed email — one feedback channel */
  private handleUnconfirmedEmail(payload: any, email: string): boolean {
    if (!this.isEmailNotConfirmed(payload)) {
      return false;
    }

    const targetEmail = email?.trim() || localStorage.getItem('pending_confirmation_email') || '';
    if (targetEmail) {
      localStorage.setItem('pending_confirmation_email', targetEmail);
    }

    this.toast.warning('البريد الإلكتروني غير مؤكد. يرجى تأكيد حسابك للتمكن من تسجيل الدخول.', {
      durationMs: 15000,
      action: {
        label: 'الانتقال لصفحة التأكيد',
        route: ['/auth/check-email'],
        queryParams: { email: targetEmail },
      },
    });
    return true;
  }

  private isEmailNotConfirmed(payload: any): boolean {
    if (!payload) return false;

    const msg =
      typeof payload === 'string'
        ? payload
        : typeof payload.message === 'string'
          ? payload.message
          : '';
    const lower = msg.toLowerCase();

    return (
      msg.includes('تأكيد البريد') ||
      lower.includes('not confirmed') ||
      lower.includes('not verified') ||
      lower.includes('email is not confirmed') ||
      (typeof payload === 'object' &&
        Number(payload.errorCode) === ErrorCode.Forbidden &&
        (msg.includes('بريد') || lower.includes('email') || lower.includes('confirm')))
    );
  }

  onGoogleLogin(): void {
    if (this.isBusy()) return;
    this.isGoogleLoading.set(true);
    this.errorMessage.set('');
    window.location.href = 'https://localhost:5001/api/google/login';
  }

  isFieldInvalid(fieldName: string): boolean {
    const control = this.loginForm.get(fieldName);
    return !!(control && control.invalid && control.touched);
  }

  getFieldError(fieldName: string): string {
    const control = this.loginForm.get(fieldName);
    if (!control || !control.errors || !control.touched) return '';

    if (control.errors['required']) {
      const labels: Record<string, string> = {
        email: 'البريد الإلكتروني',
        password: 'كلمة المرور',
      };
      return `${labels[fieldName] || fieldName} مطلوب`;
    }
    if (control.errors['email']) return 'البريد الإلكتروني غير صالح';
    if (control.errors['minlength']) {
      const min = control.errors['minlength'].requiredLength;
      return `كلمة المرور يجب أن تكون ${min} أحرف على الأقل`;
    }
    return '';
  }

  private getArabicErrorMessage(payload: any, status?: number): string {
    if (status === 0) {
      return 'لا يمكن الاتصال بالخادم. تحقق من اتصالك بالإنترنت وتأكد من تشغيل الخادم على https://localhost:5001';
    }

    if (payload && typeof payload === 'object') {
      const msg = typeof payload.message === 'string' ? payload.message.trim() : '';
      const code: number = payload.errorCode !== undefined ? Number(payload.errorCode) : -1;

      if (msg && /[\u0600-\u06FF]/.test(msg)) {
        return msg;
      }

      if (msg) {
        const lower = msg.toLowerCase();
        if (
          lower.includes('invalid credential') ||
          lower.includes('invalid email') ||
          lower.includes('incorrect password') ||
          lower.includes('user not found') ||
          lower.includes('login failed')
        ) {
          return 'البريد الإلكتروني أو كلمة المرور غير صحيحة';
        }
        if (lower.includes('locked out') || lower.includes('account locked')) {
          return 'تم قفل الحساب مؤقتاً لتكرار محاولات الدخول الخاطئة. يرجى المحاولة لاحقاً';
        }
        if (lower.includes('not confirmed') || lower.includes('not verified')) {
          return 'يرجى تأكيد البريد الإلكتروني قبل تسجيل الدخول';
        }
        if (lower.includes('disabled') || lower.includes('inactive')) {
          return 'تم تعطيل هذا الحساب. يرجى التواصل مع الدعم الفني';
        }
      }

      if (code === ErrorCode.Unauthorized || status === 401) {
        return 'بيانات تسجيل الدخول غير صحيحة أو غير مكتملة';
      }
      if (code === ErrorCode.Forbidden || status === 403) {
        return 'ليس لديك صلاحية للقيام بهذه العملية، أو أن الحساب غير مفعل';
      }
      if (code === ErrorCode.NotFound || status === 404) {
        return 'الحساب المطلوب غير موجود أو تم حذفه';
      }
      if (
        code === ErrorCode.BadRequest ||
        code === ErrorCode.UnprocessableEntity ||
        status === 400 ||
        status === 422
      ) {
        if (payload.errors && typeof payload.errors === 'object') {
          const firstKey = Object.keys(payload.errors)[0];
          const firstMsg =
            firstKey && Array.isArray(payload.errors[firstKey])
              ? payload.errors[firstKey][0]
              : null;
          if (firstMsg && /[\u0600-\u06FF]/.test(firstMsg)) return firstMsg;
        }
        return 'بيانات تسجيل الدخول غير صحيحة أو غير مكتملة';
      }
      if (code === ErrorCode.Conflict || status === 409) {
        return 'يوجد تعارض في بيانات الحساب';
      }
      if (code === ErrorCode.Timeout || status === 408) {
        return 'انتهت مهلة الاتصال بالخادم. يرجى المحاولة مرة أخرى';
      }
      if (code === ErrorCode.InternalServerError || status === 500) {
        return 'حدث خطأ داخلي في الخادم. يرجى المحاولة لاحقاً';
      }
      if (code === ErrorCode.ServiceUnavailable || status === 503) {
        return 'الخدمة غير متاحة حالياً بسبب أعمال الصيانة. يرجى المحاولة لاحقاً';
      }
    }

    if (status === 401) return 'بيانات تسجيل الدخول غير صحيحة أو غير مكتملة';
    if (status === 403) return 'ليس لديك صلاحية للقيام بهذه العملية';
    if (status === 500) return 'حدث خطأ داخلي في الخادم. يرجى المحاولة لاحقاً';

    return 'فشل تسجيل الدخول. يرجى التحقق من صحة البيانات والمحاولة مرة أخرى';
  }
}
