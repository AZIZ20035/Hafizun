import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap, catchError, throwError, of, firstValueFrom, switchMap } from 'rxjs';
import { shareReplay, finalize } from 'rxjs/operators';
import { ApiService } from '@core/http/api.service';
import { TokenService } from '@core/services/token.service';
import { ToastService } from '@core/services/toast.service';
import { ActivePlanService } from '@core/services/active-plan.service';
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
  ForgotPasswordRequest,
  ResetPasswordRequest,
} from '@shared/models/auth.model';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly tokenService = inject(TokenService);
  private readonly toast = inject(ToastService);
  private readonly activePlan = inject(ActivePlanService);

  /** Reactive auth state */
  isLoggedIn = signal<boolean>(this.tokenService.hasTokens());
  currentUser = signal<AuthUser | null>(this.tokenService.getUserFromToken());

  private activeRefresh$: Observable<ApiResponse<{ accessToken: string; refreshToken: string }>> | null = null;

  // ─── Login ────────────────────────────────────────────────

  /** Standard email/password login */
  login(credentials: LoginRequest): Observable<LoginResponse | AuthResponse> {
    return this.api.post<LoginResponse | AuthResponse>('login', credentials).pipe(
      tap((res) => this.handleAuthSuccess(res, credentials.rememberMe ?? true)),
      catchError((err) => throwError(() => err))
    );
  }

  // ─── Register ─────────────────────────────────────────────

  /** Register a new account (no auto-login; email must be confirmed first) */
  register(data: RegisterRequest): Observable<RegisterResponse> {
    return this.api.post<RegisterResponse>('register', data).pipe(
      catchError((err) => throwError(() => err))
    );
  }

  // ─── Email Confirmation ───────────────────────────────────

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

  // ─── Password Recovery ─────────────────────────────────────

  /** Request password reset link */
  forgotPassword(data: ForgotPasswordRequest): Observable<ApiResponse<string>> {
    return this.api.post<ApiResponse<string>>('auth/forgot-password', data).pipe(
      catchError((err) => throwError(() => err))
    );
  }

  /** Reset password using email and token */
  resetPassword(data: ResetPasswordRequest): Observable<ApiResponse<string>> {
    return this.api.post<ApiResponse<string>>('auth/reset-password', data).pipe(
      catchError((err) => throwError(() => err))
    );
  }

  // ─── Google OAuth ─────────────────────────────────────────

  /** Google OAuth login */
  googleLogin(request: GoogleLoginRequest): Observable<AuthResponse> {
    return this.api.post<AuthResponse>('Auth/google-login', request).pipe(
      tap((res) => this.handleAuthSuccess(res, true)),
      catchError((err) => throwError(() => err))
    );
  }

  /** Exchange Google Authorization Code for JWT and Refresh Token */
  exchangeGoogleCode(code: string): Observable<LoginResponse> {
    return this.api.post<LoginResponse>(`google/exchange?code=${encodeURIComponent(code)}`, {}).pipe(
      tap((res) => this.handleAuthSuccess(res, true)),
      catchError((err) => throwError(() => err))
    );
  }

  // ─── Token Refresh ────────────────────────────────────────

  /**
   * Refresh the access token using the stored refresh token.
   * On success: replaces both tokens, updates auth state.
   * On failure: clears tokens, shows toast, redirects to login.
   */
  refreshToken(): Observable<ApiResponse<{ accessToken: string; refreshToken: string }>> {
    if (this.activeRefresh$) {
      return this.activeRefresh$;
    }

    const refreshToken = this.tokenService.getRefreshToken();
    if (!refreshToken) {
      this.handleSessionExpired();
      return throwError(() => new Error('No refresh token available'));
    }

    const rememberMe = this.tokenService.isRememberMe();

    this.activeRefresh$ = this.api.post<ApiResponse<{ accessToken: string; refreshToken: string }>>(
      'refresh',
      { refreshToken }
    ).pipe(
      switchMap((res) => {
        const success = res?.success ?? res?.isSuccess;
        if (success && res.data?.accessToken && res.data?.refreshToken) {
          this.tokenService.setTokens(res.data.accessToken, res.data.refreshToken, rememberMe);
          this.isLoggedIn.set(true);
          this.currentUser.set(this.tokenService.getUserFromToken());
          return of(res);
        }
        this.handleSessionExpired();
        return throwError(() => new Error('Token refresh soft-failed'));
      }),
      catchError((err) => {
        // Avoid double toast/clear if switchMap already expired the session
        if (this.tokenService.getRefreshToken()) {
          this.handleSessionExpired();
        }
        return throwError(() => err);
      }),
      finalize(() => {
        this.activeRefresh$ = null;
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );

    return this.activeRefresh$;
  }

  // ─── Logout ───────────────────────────────────────────────

  /**
   * Call backend logout endpoint (authorized request).
   * After endpoint responds (success or error), clear session tokens and redirect to login.
   * If user is not authorized, clear session directly without calling backend.
   */
  logout(): Observable<ApiResponse<string> | null> {
    if (!this.isLoggedIn() || !this.tokenService.getAccessToken()) {
      this.clearSession();
      this.router.navigate(['/auth/login']);
      return of(null);
    }

    const logout$ = this.api.post<ApiResponse<string>>('logout', {}).pipe(
      catchError(() => of(null)),
      finalize(() => {
        this.clearSession();
        this.router.navigate(['/auth/login']);
      }),
      shareReplay(1)
    );

    logout$.subscribe();
    return logout$;
  }

  // ─── Session Initialization (page reload) ─────────────────

  /**
   * Called by APP_INITIALIZER on app startup.
   * If a refresh token exists but no access token in memory (page reload),
   * silently refresh to restore the session.
   */
  async initSession(): Promise<void> {
    const hasRefreshToken = !!this.tokenService.getRefreshToken();
    const hasAccessToken = !!this.tokenService.getAccessToken();

    if (hasRefreshToken && !hasAccessToken) {
      try {
        await firstValueFrom(this.refreshToken());
      } catch {
        // Refresh failed — session expired, tokens already cleared by refreshToken()
      }
    }
  }

  // ─── Public Accessors ─────────────────────────────────────

  /** Read access token from memory */
  getToken(): string | null {
    return this.tokenService.getAccessToken();
  }

  // ─── Private Helpers ──────────────────────────────────────

  /** Check if any token exists */
  private hasToken(): boolean {
    return this.tokenService.hasTokens();
  }

  /** Handle legacy single-token flows (e.g. Google code exchange) */
  private handleToken(token: string, rememberMe: boolean = true): void {
    if (token) {
      this.tokenService.setAccessToken(token);
      this.isLoggedIn.set(true);
      this.currentUser.set(this.tokenService.getUserFromToken());
    }
  }

  /** Extract tokens from login/auth response and store them */
  private handleAuthSuccess(response: LoginResponse | AuthResponse, rememberMe: boolean = true): void {
    // New API shape: { success, data: { accessToken, refreshToken } }
    const loginRes = response as LoginResponse;
    const authRes = response as AuthResponse;

    const accessToken =
      loginRes?.data?.accessToken ||
      authRes?.accessToken ||
      authRes?.token;

    const refreshToken =
      loginRes?.data?.refreshToken ||
      authRes?.refreshToken;

    if (accessToken && refreshToken) {
      this.tokenService.setTokens(accessToken, refreshToken, rememberMe);
      this.isLoggedIn.set(true);
      this.currentUser.set(this.tokenService.getUserFromToken());
    } else if (accessToken) {
      // Fallback: only access token (legacy/Google flows)
      this.handleToken(accessToken, rememberMe);
    }
  }

  /** Handle session expiry: clear state, toast, redirect */
  private handleSessionExpired(): void {
    this.clearSession();
    this.toast.warning('انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.', {
      durationMs: 5000,
    });
    this.router.navigate(['/auth/login']);
  }

  /** Clear all tokens and reactive auth state */
  clearSession(): void {
    this.tokenService.removeTokens();
    this.isLoggedIn.set(false);
    this.currentUser.set(null);
    this.activePlan.clear();
  }
}
