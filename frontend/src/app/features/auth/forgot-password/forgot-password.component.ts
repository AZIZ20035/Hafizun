import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { AuthService } from '@core/services/auth.service';
import { ThemeService } from '@core/services/theme.service';
import { HttpErrorResponse } from '@angular/common/http';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [CommonModule, RouterLink, ReactiveFormsModule],
  templateUrl: './forgot-password.component.html',
  styleUrl: './forgot-password.component.css',
})
export class ForgotPasswordComponent {
  readonly themeService = inject(ThemeService);
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);

  isLoading = signal<boolean>(false);
  isSuccess = signal<boolean>(false);
  errorMessage = signal<string>('');
  successMessage = signal<string>('');

  forgotForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
  });

  isFieldInvalid(fieldName: string): boolean {
    const control = this.forgotForm.get(fieldName);
    return !!(control && control.invalid && control.touched);
  }

  getFieldError(fieldName: string): string {
    const control = this.forgotForm.get(fieldName);
    if (!control || !control.errors || !control.touched) return '';

    if (control.errors['required']) {
      return 'البريد الإلكتروني مطلوب';
    }
    if (control.errors['email']) {
      return 'أدخل بريدًا صحيحًا';
    }
    return '';
  }

  onSubmit(): void {
    if (this.forgotForm.invalid) {
      this.forgotForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    const email = this.forgotForm.value.email;

    this.authService.forgotPassword({ email }).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        const success = res?.success ?? res?.isSuccess;
        if (success) {
          this.isSuccess.set(true);
          this.successMessage.set(res.message || 'تحقق من بريدك، أرسلنا رابط الاستعادة');
        } else {
          this.errorMessage.set(res.message || 'حدث خطأ أثناء إرسال رابط الاستعادة.');
        }
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        if (err.status === 429) {
          this.errorMessage.set('لقد تجاوزت عدد المحاولات المسموح بها. يرجى المحاولة مرة أخرى بعد قليل.');
        } else {
          this.errorMessage.set(err.error?.message || 'حدث خطأ غير متوقع، يرجى المحاولة لاحقاً.');
        }
      }
    });
  }
}
