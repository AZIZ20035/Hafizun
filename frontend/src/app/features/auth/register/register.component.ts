import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, Router } from '@angular/router';
import {
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  Validators,
  AbstractControl,
  ValidationErrors,
} from '@angular/forms';
import { AuthService } from '@core/services/auth.service';
import { ThemeService } from '@core/services/theme.service';
import { HttpErrorResponse } from '@angular/common/http';
import { ErrorCode, RegisterRequest } from '@shared/models/auth.model';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [CommonModule, RouterLink, ReactiveFormsModule],
  templateUrl: './register.component.html',
  styleUrl: './register.component.css',
})
export class RegisterComponent {
  readonly themeService = inject(ThemeService);
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  showPassword = signal<boolean>(false);
  showConfirmPassword = signal<boolean>(false);
  isLoading = signal<boolean>(false);
  errorMessage = signal<string>('');

  registerForm: FormGroup = this.fb.group(
    {
      fullName: ['', [Validators.required, Validators.minLength(2)]],
      userName: ['', [Validators.required, Validators.minLength(3), Validators.pattern(/^[a-zA-Z0-9_]+$/)]],
      email: ['', [Validators.required, Validators.email]],
      phoneNumber: [''],
      password: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: this.passwordMatchValidator }
  );

  /** Custom cross-field validator for password confirmation */
  passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
    const password = control.get('password');
    const confirmPassword = control.get('confirmPassword');
    if (password && confirmPassword && password.value !== confirmPassword.value) {
      confirmPassword.setErrors({ passwordMismatch: true });
      return { passwordMismatch: true };
    }
    return null;
  }

  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
  }

  toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword.update(v => !v);
  }

  onSubmit(): void {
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
        if (res && res.isSuccess === false) {
          if (res.errorCode === ErrorCode.InternalServerError) {
            this.router.navigate(['/server-error']);
            return;
          }
          if (res.errorCode === ErrorCode.ServiceUnavailable) {
            this.router.navigate(['/maintenance']);
            return;
          }
          if (res.errorCode === ErrorCode.NotFound) {
            this.router.navigate(['/not-found']);
            return;
          }
          if (res.errorCode === ErrorCode.Forbidden) {
            this.router.navigate(['/forbidden']);
            return;
          }
          if (res.errorCode === ErrorCode.Unauthorized) {
            this.authService.logout();
            return;
          }

          this.errorMessage.set(
            res.message || this.getErrorMessageByErrorCode(res.errorCode)
          );
          return;
        }

        if (this.authService.isLoggedIn() || (res?.data && typeof res.data === 'string' && res.data.length > 20)) {
          this.router.navigate(['/app/today']);
        } else {
          this.router.navigate(['/auth/login']);
        }
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        const errorBody = err.error;
        const code: number = errorBody?.errorCode ?? -1;

        if (
          err.status === 500 || code === ErrorCode.InternalServerError ||
          err.status === 503 || code === ErrorCode.ServiceUnavailable ||
          err.status === 404 || code === ErrorCode.NotFound ||
          err.status === 403 || code === ErrorCode.Forbidden ||
          err.status === 401 || code === ErrorCode.Unauthorized
        ) {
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
        } else if (err.status === 0) {
          this.errorMessage.set('لا يمكن الاتصال بالخادم. تحقق من اتصالك بالإنترنت وتأكد من تشغيل الخادم على https://localhost:5001');
        } else {
          this.errorMessage.set(errorBody?.message || 'حدث خطأ غير متوقع. حاول مرة أخرى');
        }
      },
    });
  }

  onGoogleSignup(): void {
    // Google OAuth — will be integrated with backend endpoint
    console.log('Google OAuth signup triggered');
  }

  /** Password strength meter (0–4) */
  get passwordStrength(): number {
    const pw = this.registerForm.get('password')?.value || '';
    if (!pw) return 0;
    let score = 0;
    if (pw.length >= 6) score++;
    if (pw.length >= 10) score++;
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
    };

    if (control.errors['required']) return `${labels[fieldName] || fieldName} مطلوب`;
    if (control.errors['email']) return 'البريد الإلكتروني غير صالح';
    if (control.errors['minlength']) {
      const min = control.errors['minlength'].requiredLength;
      return `${labels[fieldName]} يجب أن يكون ${min} أحرف على الأقل`;
    }
    if (control.errors['pattern']) return 'اسم المستخدم يمكن أن يحتوي على أحرف إنجليزية وأرقام و _ فقط';
    if (control.errors['passwordMismatch']) return 'كلمتا المرور غير متطابقتين';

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
}
