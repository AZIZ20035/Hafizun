import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '@core/services/auth.service';
import { ThemeService } from '@core/services/theme.service';

type ConfirmViewState = 'loading' | 'success' | 'error';

@Component({
  selector: 'app-email-confirmed',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './email-confirmed.component.html',
  styleUrl: './email-confirmed.component.css',
})
export class EmailConfirmedComponent implements OnInit {
  readonly themeService = inject(ThemeService);
  private readonly route = inject(ActivatedRoute);
  private readonly authService = inject(AuthService);

  state = signal<ConfirmViewState>('loading');
  message = signal<string>('');

  ngOnInit(): void {
    const userId = this.route.snapshot.queryParamMap.get('userId')?.trim() || '';
    const token = this.route.snapshot.queryParamMap.get('token')?.trim() || '';

    if (!userId || !token) {
      this.state.set('error');
      this.message.set('رابط التأكيد غير صالح أو ناقص. اطلب رسالة تأكيد جديدة من صفحة التسجيل.');
      return;
    }

    this.authService.confirmEmail(userId, token).subscribe({
      next: (res) => {
        const isSuccess = res?.success ?? res?.isSuccess;
        if (isSuccess === false) {
          this.state.set('error');
          this.message.set(res.message || 'تعذر تأكيد البريد الإلكتروني.');
          return;
        }
        this.state.set('success');
        this.message.set(res?.message || 'تم تأكيد بريدك الإلكتروني بنجاح. يمكنك تسجيل الدخول الآن.');
      },
      error: (err: HttpErrorResponse) => {
        this.state.set('error');
        this.message.set(
          err.error?.message ||
            'انتهت صلاحية رابط التأكيد أو أنه غير صالح. يمكنك طلب رسالة جديدة.'
        );
      },
    });
  }
}
