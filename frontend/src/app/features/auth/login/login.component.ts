import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, Router } from '@angular/router';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { AuthService } from '@core/services/auth.service';
import { ThemeService } from '@core/services/theme.service';
import { HttpErrorResponse } from '@angular/common/http';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, RouterLink, ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
})
export class LoginComponent {
  readonly themeService = inject(ThemeService);
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  showPassword = signal<boolean>(false);
  isLoading = signal<boolean>(false);
  errorMessage = signal<string>('');

  loginForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
    rememberMe: [false],
  });

  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
  }

  onSubmit(): void {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set('');

    this.authService.login(this.loginForm.value).subscribe({
      next: () => {
        this.router.navigate(['/app/today']);
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        if (err.status === 401) {
          this.errorMessage.set('البريد الإلكتروني أو كلمة المرور غير صحيحة');
        } else if (err.status === 0) {
          this.errorMessage.set('لا يمكن الاتصال بالخادم. تحقق من اتصالك بالإنترنت');
        } else {
          this.errorMessage.set(err.error?.message || 'حدث خطأ غير متوقع. حاول مرة أخرى');
        }
      },
    });
  }

  onGoogleLogin(): void {
    // Google OAuth — will be integrated with backend endpoint
    // For now, this serves as the UI trigger point
    console.log('Google OAuth login triggered');
  }

  /** Helper for template field validation */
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
}
