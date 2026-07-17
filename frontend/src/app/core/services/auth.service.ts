import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap, catchError, throwError } from 'rxjs';
import { ApiService } from '@core/http/api.service';
import { TokenService } from '@core/services/token.service';
import { HttpParams } from '@angular/common/http';
import {
  LoginRequest,
  RegisterRequest,
  AuthResponse,
  LoginResponse,
  GoogleLoginRequest,
  RegisterResponse,
  AuthUser,
  ApiResponse,
} from '@shared/models/auth.model';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly tokenService = inject(TokenService);

  /** Reactive auth state */
  isLoggedIn = signal<boolean>(this.tokenService.hasToken());
  currentUser = signal<AuthUser | null>(this.tokenService.getUserFromToken());

  /** Standard email/password login */
  login(credentials: LoginRequest): Observable<LoginResponse | AuthResponse> {
    return this.api.post<LoginResponse | AuthResponse>('login', credentials).pipe(
      tap((res) => this.handleAuthSuccess(res, credentials.rememberMe ?? true)),
      catchError((err) => throwError(() => err))
    );
  }

  /** Register a new account */
  register(data: RegisterRequest): Observable<RegisterResponse> {
    return this.api.post<RegisterResponse>('register', data).pipe(
      tap((res) => {
        if (res?.isSuccess && res.data && typeof res.data === 'string' && res.data.length > 20) {
          this.handleToken(res.data, true);
        }
      }),
      catchError((err) => throwError(() => err))
    );
  }

  /** Confirm email via link token */
  confirmEmail(userId: string, token: string): Observable<ApiResponse<string>> {
    const params = new HttpParams()
      .set('userId', userId)
      .set('token', token);
    return this.api.get<ApiResponse<string>>('confirm-email', params).pipe(
      catchError((err) => throwError(() => err))
    );
  }

  /** Resend email confirmation link */
  resendConfirmationEmail(email: string): Observable<ApiResponse<string>> {
    return this.api.post<ApiResponse<string>>('confirm-email/resend', { email }).pipe(
      catchError((err) => throwError(() => err))
    );
  }

  /** Google OAuth login */
  googleLogin(request: GoogleLoginRequest): Observable<AuthResponse> {
    return this.api.post<AuthResponse>('Auth/google-login', request).pipe(
      tap((res) => this.handleAuthSuccess(res, true)),
      catchError((err) => throwError(() => err))
    );
  }

  /** Exchange Google Authorization Code for JWT */
  exchangeGoogleCode(code: string): Observable<ApiResponse<string>> {
    return this.api.post<ApiResponse<string>>(`google/exchange?code=${encodeURIComponent(code)}`, {}).pipe(
      tap((res) => {
        if (res?.isSuccess && res.data) {
          this.handleToken(res.data, true);
        }
      }),
      catchError((err) => throwError(() => err))
    );
  }

  /** Clear session and navigate to login */
  logout(): void {
    this.tokenService.removeToken();
    this.isLoggedIn.set(false);
    this.currentUser.set(null);
    this.router.navigate(['/auth/login']);
  }

  /** Read JWT from storage */
  getToken(): string | null {
    return this.tokenService.getToken();
  }

  /** Check if a token exists */
  private hasToken(): boolean {
    return this.tokenService.hasToken();
  }

  /** Store token securely */
  private handleToken(token: string, rememberMe: boolean = true): void {
    if (token) {
      this.tokenService.setToken(token, rememberMe);
      this.isLoggedIn.set(true);
      this.currentUser.set(this.tokenService.getUserFromToken());
    }
  }

  /** Store token and update reactive state */
  private handleAuthSuccess(response: LoginResponse | AuthResponse, rememberMe: boolean = true): void {
    const token =
      (response as LoginResponse)?.data?.accessToken ||
      (response as AuthResponse)?.accessToken ||
      (response as AuthResponse)?.token;

    if (token) {
      this.handleToken(token, rememberMe);
    }
  }
}
