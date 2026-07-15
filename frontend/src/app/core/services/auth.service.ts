import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap, catchError, throwError } from 'rxjs';
import { ApiService } from '@core/http/api.service';
import {
  LoginRequest,
  RegisterRequest,
  AuthResponse,
  GoogleLoginRequest,
  RegisterResponse,
} from '@shared/models/auth.model';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly TOKEN_KEY = 'token';

  /** Reactive auth state */
  isLoggedIn = signal<boolean>(this.hasToken());

  /** Standard email/password login */
  login(credentials: LoginRequest): Observable<AuthResponse> {
    return this.api.post<AuthResponse>('Auth/login', credentials).pipe(
      tap((res) => this.handleAuthSuccess(res)),
      catchError((err) => throwError(() => err))
    );
  }

  /** Register a new account */
  register(data: RegisterRequest): Observable<RegisterResponse> {
    return this.api.post<RegisterResponse>('register', data).pipe(
      tap((res) => {
        if (res?.isSuccess && res.data && typeof res.data === 'string' && res.data.length > 20) {
          this.handleToken(res.data);
        }
      }),
      catchError((err) => throwError(() => err))
    );
  }

  /** Google OAuth login */
  googleLogin(request: GoogleLoginRequest): Observable<AuthResponse> {
    return this.api.post<AuthResponse>('Auth/google-login', request).pipe(
      tap((res) => this.handleAuthSuccess(res)),
      catchError((err) => throwError(() => err))
    );
  }

  /** Clear session and navigate to login */
  logout(): void {
    localStorage.removeItem(this.TOKEN_KEY);
    this.isLoggedIn.set(false);
    this.router.navigate(['/auth/login']);
  }

  /** Read JWT from storage */
  getToken(): string | null {
    return localStorage.getItem(this.TOKEN_KEY);
  }

  /** Check if a token exists */
  private hasToken(): boolean {
    if (typeof window === 'undefined') return false;
    return !!localStorage.getItem(this.TOKEN_KEY);
  }

  /** Store token directly */
  private handleToken(token: string): void {
    if (token) {
      localStorage.setItem(this.TOKEN_KEY, token);
      this.isLoggedIn.set(true);
    }
  }

  /** Store token and update reactive state */
  private handleAuthSuccess(response: AuthResponse): void {
    if (response?.token) {
      this.handleToken(response.token);
    }
  }
}
