import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, Router, ActivatedRoute } from '@angular/router';
import {
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  Validators,
} from '@angular/forms';
import { AuthService } from '@core/services/auth.service';
import { TokenService } from '@core/services/token.service';
import { ThemeService } from '@core/services/theme.service';
import { OnboardingService } from '@features/onboarding/services/onboarding.service';
import { ActivePlanService } from '@core/services/active-plan.service';
import { HttpErrorResponse } from '@angular/common/http';
import { ErrorCode, RegisterRequest } from '@shared/models/auth.model';
import { passwordRulesValidator, passwordMatchValidator } from '@shared/validators/password.validators';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, RouterLink, ReactiveFormsModule],
  templateUrl: './register.component.html',
  styleUrl: './register.component.css',
})
export class RegisterComponent implements OnInit {
  readonly themeService = inject(ThemeService);
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly tokenService = inject(TokenService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly onboardingService = inject(OnboardingService);
  private readonly activePlan = inject(ActivePlanService);

  showPassword = signal<boolean>(false);
  showConfirmPassword = signal<boolean>(false);
  isLoading = signal<boolean>(false);
  isGoogleLoading = signal<boolean>(false);
  errorMessage = signal<string>('');

  /** Either auth action in progress — disables both buttons. */
  readonly isBusy = computed(() => this.isLoading() || this.isGoogleLoading());

  ngOnInit(): void {
    if (this.authService.isLoggedIn() || this.tokenService.hasTokens()) {
      this.router.navigate(['/app/today']);
      return;
    }
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('check_email_authorized');
    }

    const code = this.route.snapshot.queryParamMap.get('code');
    if (code) {
      this.isGoogleLoading.set(true);
      this.errorMessage.set('');
      this.authService.exchangeGoogleCode(code).subscribe({
        next: (res) => {
          this.isGoogleLoading.set(false);
          const isSuccess = res?.success ?? res?.isSuccess;
          if (isSuccess === false) {
            const errCodeNum = Number(res?.errorCode);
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
            this.errorMessage.set(res?.message || 'فشل التسجيل باستخدام Google.');
            return;
          }
          this.onboardingService.requestTour();
          void this.enterAppAfterAuth();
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
          this.errorMessage.set(err.error?.message || 'فشل التسجيل باستخدام Google.');
        },
      });
    }
  }

  registerForm: FormGroup = this.fb.group(
    {
      fullName: [
        '',
        [
          Validators.required,
          Validators.minLength(3),
          Validators.maxLength(100),
        ],
      ],
      userName: [
        '',
        [
          Validators.required,
          Validators.minLength(3),
          Validators.maxLength(50),
          Validators.pattern(/^[a-zA-Z0-9_\-.@+]*$/),
        ],
      ],
      email: [
        '',
        [Validators.required, Validators.email, Validators.maxLength(150)],
      ],
      phoneNumber: ['', [Validators.pattern(/^\+?[1-9]\d{1,14}$/)]],
      password: ['', [Validators.required, passwordRulesValidator]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: passwordMatchValidator() }
  );



  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
  }

  toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword.update(v => !v);
  }

  onSubmit(): void {
    if (this.isBusy()) return;
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set('');

    const { fullName, userName, email, phoneNumber, password } = this.registerForm.value;
    const requestPayload: RegisterRequest = {
      fullName: fullName || '',
      userName: userName || '',
      email: email || '',
      phoneNumber: phoneNumber || '',
      password: password || '',
    };

    this.authService.register(requestPayload).subscribe({
      next: (res) => {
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
          if (errCodeNum === ErrorCode.NotFound || errCodeNum === ErrorCode.Forbidden) {
            this.router.navigate(['/not-found']);
            return;
          }
          if (errCodeNum === ErrorCode.Unauthorized) {
            this.authService.logout();
            return;
          }

          this.errorMessage.set(
            res.message || this.getErrorMessageByErrorCode(errCodeNum)
          );
          return;
        }

        // Email/password register never returns a session token — always go to check-email.
        if (requestPayload.email) {
          localStorage.setItem('pending_confirmation_email', requestPayload.email);
        }
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('check_email_authorized', 'true');
        }
        this.router.navigate(['/auth/check-email'], {
          queryParams: { email: requestPayload.email },
          state: { allowedCheckEmail: true },
        });
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        const errorBody = err.error;
        const code: number = Number(errorBody?.errorCode ?? -1);

        if (err.status === 500 || code === ErrorCode.InternalServerError) {
          this.router.navigate(['/server-error']);
          return;
        }
        if (err.status === 503 || err.status === 0 || code === ErrorCode.ServiceUnavailable) {
          this.router.navigate(['/maintenance']);
          return;
        }
        if (err.status === 404 || code === ErrorCode.NotFound || err.status === 403) {
          this.router.navigate(['/not-found']);
          return;
        }

        if (errorBody && typeof errorBody === 'object' && errorBody.message) {
          this.errorMessage.set(errorBody.message);
        } else if (errorBody && typeof errorBody === 'object' && errorBody.errors) {
          const firstErrorKey = Object.keys(errorBody.errors)[0];
          const firstErrorMsg = firstErrorKey ? errorBody.errors[firstErrorKey][0] : null;
          this.errorMessage.set(firstErrorMsg || 'بيانات التسجيل غير صحيحة');
        } else if (errorBody && typeof errorBody === 'object' && errorBody.errorCode !== undefined) {
          this.errorMessage.set(this.getErrorMessageByErrorCode(errorBody.errorCode));
        } else if (err.status === 409 || err.status === 400) {
          this.errorMessage.set(errorBody?.message || 'البريد الإلكتروني أو اسم المستخدم مسجل بالفعل');
        } else {
          this.errorMessage.set(errorBody?.message || 'بيانات التسجيل غير صحيحة. يرجى المحاولة مرة أخرى');
        }
      },
    });
  }

  onGoogleSignup(): void {
    if (this.isBusy()) return;
    this.isGoogleLoading.set(true);
    this.errorMessage.set('');
    window.location.href = 'https://localhost:5001/api/google/register';
  }

  /** Password strength meter (0–4) */
  get passwordStrength(): number {
    const pw = this.registerForm.get('password')?.value || '';
    if (!pw) return 0;
    let score = 0;
    if (pw.length >= 8) score++;
    if (pw.length >= 12) score++;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    return Math.min(4, score);
  }

  get passwordStrengthLabel(): string {
    const labels = ['', 'ضعيفة', 'مقبولة', 'جيدة', 'قوية'];
    return labels[this.passwordStrength] || '';
  }

  get passwordStrengthColor(): string {
    const colors = ['', '#ef4444', '#f97316', '#cfa83c', '#22c55e'];
    return colors[this.passwordStrength] || '';
  }

  /** Helper for template field validation */
  isFieldInvalid(fieldName: string): boolean {
    const control = this.registerForm.get(fieldName);
    return !!(control && control.invalid && control.touched);
  }

  getFieldError(fieldName: string): string {
    const control = this.registerForm.get(fieldName);
    if (!control || !control.errors || !control.touched) return '';

    const labels: Record<string, string> = {
      fullName: 'الاسم الكامل',
      userName: 'اسم المستخدم',
      email: 'البريد الإلكتروني',
      password: 'كلمة المرور',
      confirmPassword: 'تأكيد كلمة المرور',
      phoneNumber: 'رقم الهاتف',
    };

    if (control.errors['required']) {
      if (fieldName === 'fullName') return 'الاسم الكامل مطلوب.';
      if (fieldName === 'email') return 'البريد الإلكتروني مطلوب.';
      if (fieldName === 'userName') return 'اسم المستخدم مطلوب.';
      if (fieldName === 'password') return 'كلمة المرور مطلوبة.';
      if (fieldName === 'confirmPassword') return 'تأكيد كلمة المرور مطلوب.';
      return `${labels[fieldName] || fieldName} مطلوب.`;
    }

    if (fieldName === 'fullName') {
      if (control.errors['minlength']) return 'يجب ألا يقل الاسم الكامل عن 3 أحرف.';
      if (control.errors['maxlength']) return 'يجب ألا يتجاوز الاسم الكامل 100 حرف.';
    }

    if (fieldName === 'email') {
      if (control.errors['email']) return 'يرجى إدخال بريد إلكتروني صحيح.';
      if (control.errors['maxlength']) return 'يجب ألا يتجاوز البريد الإلكتروني 150 حرفاً.';
    }

    if (fieldName === 'userName') {
      if (control.errors['minlength']) return 'يجب ألا يقل اسم المستخدم عن 3 أحرف.';
      if (control.errors['maxlength']) return 'يجب ألا يتجاوز اسم المستخدم 50 حرفاً.';
      if (control.errors['pattern']) return 'يمكن لاسم المستخدم أن يحتوي فقط على أحرف، أرقام، والرموز _ - . @ +';
    }

    if (fieldName === 'phoneNumber') {
      if (control.errors['pattern']) return 'صيغة رقم الهاتف غير صحيحة.';
    }

    if (fieldName === 'password') {
      if (control.errors['minlength']) return 'يجب ألا تقل كلمة المرور عن 8 أحرف.';
      if (control.errors['missingUpperCase']) return 'يجب أن تحتوي كلمة المرور على حرف كبير واحد على الأقل.';
      if (control.errors['missingLowerCase']) return 'يجب أن تحتوي كلمة المرور على حرف صغير واحد على الأقل.';
      if (control.errors['missingNumber']) return 'يجب أن تحتوي كلمة المرور على رقم واحد على الأقل.';
      if (control.errors['missingSpecialChar']) return 'يجب أن تحتوي كلمة المرور على رمز خاص واحد على الأقل.';
    }

    if (fieldName === 'confirmPassword') {
      if (control.errors['passwordMismatch']) return 'كلمتا المرور غير متطابقتين.';
    }

    return '';
  }

  private getErrorMessageByErrorCode(code: number | ErrorCode): string {
    switch (code) {
      case ErrorCode.Conflict:
        return 'البريد الإلكتروني أو اسم المستخدم مسجل بالفعل';
      case ErrorCode.BadRequest:
      case ErrorCode.UnprocessableEntity:
        return 'بيانات التسجيل غير صحيحة أو غير مكتملة';
      case ErrorCode.Unauthorized:
        return 'غير مصرح للقيام بهذه العملية';
      case ErrorCode.Forbidden:
        return 'ليس لديك صلاحية للقيام بهذه العملية';
      case ErrorCode.NotFound:
        return 'الرابط أو المورد المطلوب غير موجود';
      case ErrorCode.Timeout:
        return 'انتهت مهلة الاتصال بالخادم';
      case ErrorCode.InternalServerError:
      case ErrorCode.ServiceUnavailable:
        return 'حدث خطأ في الخادم. يرجى المحاولة لاحقاً';
      default:
        return 'حدث خطأ أثناء التسجيل. حاول مرة أخرى';
    }
  }

  private async enterAppAfterAuth(): Promise<void> {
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
    await this.router.navigateByUrl('/app/today');
  }
}
