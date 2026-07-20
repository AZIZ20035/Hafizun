import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { AuthService } from '@core/services/auth.service';
import { ThemeService } from '@core/services/theme.service';
import { HttpErrorResponse } from '@angular/common/http';
import { passwordRulesValidator, passwordMatchValidator } from '@shared/validators/password.validators';

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [CommonModule, RouterLink, ReactiveFormsModule],
  templateUrl: './reset-password.component.html',
  styleUrl: './reset-password.component.css',
})
export class ResetPasswordComponent implements OnInit {
  readonly themeService = inject(ThemeService);
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  email = signal<string>('');
  token = signal<string>('');

  isLinkInvalid = signal<boolean>(false);
  isLoading = signal<boolean>(false);
  isSuccess = signal<boolean>(false);

  errorMessage = signal<string>('');
  successMessage = signal<string>('');

  showPassword = signal<boolean>(false);
  showConfirmPassword = signal<boolean>(false);

  resetForm: FormGroup = this.fb.group(
    {
      newPassword: ['', [Validators.required, passwordRulesValidator]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: passwordMatchValidator('newPassword', 'confirmPassword') }
  );

  ngOnInit(): void {
    const rawEmail = this.route.snapshot.queryParamMap.get('email');
    const rawToken = this.route.snapshot.queryParamMap.get('token');

    if (!rawEmail || !rawToken) {
      this.isLinkInvalid.set(true);
      this.errorMessage.set('رابط إعادة التعيين غير صالح أو انتهت صلاحيته');
      return;
    }

    try {
      const decodedEmail = decodeURIComponent(rawEmail);
      const decodedToken = decodeURIComponent(rawToken);

      this.email.set(decodedEmail);
      this.token.set(decodedToken);
    } catch (e) {
      this.isLinkInvalid.set(true);
      this.errorMessage.set('رابط إعادة التعيين غير صالح أو انتهت صلاحيته');
    }
  }

  isFieldInvalid(fieldName: string): boolean {
    const control = this.resetForm.get(fieldName);
    return !!(control && control.invalid && control.touched);
  }

  getFieldError(fieldName: string): string {
    const control = this.resetForm.get(fieldName);
    if (!control || !control.errors || !control.touched) return '';

    if (control.errors['required']) {
      return fieldName === 'newPassword' ? 'كلمة المرور الجديدة مطلوبة' : 'تأكيد كلمة المرور مطلوب';
    }

    if (fieldName === 'newPassword') {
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

  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
  }

  toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword.update(v => !v);
  }

  onSubmit(): void {
    if (this.resetForm.invalid) {
      this.resetForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    const payload = {
      email: this.email(),
      token: this.token(),
      newPassword: this.resetForm.value.newPassword,
      confirmPassword: this.resetForm.value.confirmPassword,
    };

    this.authService.resetPassword(payload).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        const success = res?.success ?? res?.isSuccess;
        if (success) {
          this.isSuccess.set(true);
          this.successMessage.set(res.message || 'تم تغيير كلمة المرور بنجاح، يمكنك تسجيل الدخول الآن');
          this.resetForm.reset();
        } else {
          const msg = res.message || '';
          if (msg.includes('غير صالح') || msg.includes('انتهت صلاحيته') || msg.includes('expired') || msg.includes('invalid')) {
            this.isLinkInvalid.set(true);
          }
          this.errorMessage.set(res.message || 'فشل إعادة تعيين كلمة المرور.');
        }
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        const errorMsg = err.error?.message || err.message || 'حدث خطأ غير متوقع، يرجى المحاولة لاحقاً.';
        if (errorMsg.includes('غير صالح') || errorMsg.includes('انتهت صلاحيته') || errorMsg.includes('expired') || errorMsg.includes('invalid')) {
          this.isLinkInvalid.set(true);
        }
        this.errorMessage.set(errorMsg);
      }
    });
  }
}
