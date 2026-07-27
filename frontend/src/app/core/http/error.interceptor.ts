import { HttpInterceptorFn, HttpErrorResponse, HttpRequest, HttpHandlerFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError, switchMap, filter, take, Observable } from 'rxjs';
import { BehaviorSubject } from 'rxjs';
import { ErrorCode } from '@shared/models/api-response.model';
import { AuthService } from '@core/services/auth.service';
import { TokenService } from '@core/services/token.service';

/**
 * Shared state for the refresh lock.
 * When `isRefreshing` is true, all 401'd requests queue on `refreshTokenSubject`.
 * Once the single refresh completes, all queued requests are replayed with the new token.
 */
let isRefreshing = false;
const refreshTokenSubject = new BehaviorSubject<string | null>(null);

/**
 * Global HTTP error handler with automatic token refresh.
 *
 * 401 Unauthorized (non-auth URLs):
 *   1. If not already refreshing → call /auth/refresh, then retry original request.
 *   2. If already refreshing → queue until the active refresh completes, then retry.
 *   3. If refresh fails → AuthService.refreshToken() handles toast + redirect.
 *
 * Other status codes are handled as before:
 *   403 → /forbidden
 *   404 → /not-found
 *   500 → /server-error
 *   503 → /maintenance
 *
 * Auth-flow URLs (login/register/confirm-email/google) skip global handling
 * so they can show inline errors.
 * Recitation URLs (`/recitation/`) also skip global navigation and surface
 * downtime via toast on the session-setup screen instead of /maintenance.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const authService = inject(AuthService);
  const tokenService = inject(TokenService);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      const status = error.status;
      const errorCode: number = error.error?.errorCode ?? -1;
      const url = req.url.toLowerCase();

      const isAuthUrl =
        url.includes('/login') ||
        url.includes('/register') ||
        url.includes('/refresh') ||
        url.includes('/confirm-email') ||
        url.includes('/google/') ||
        url.includes('/logout');

      // Recitation start/end handle downtime locally (toast) — never bounce to /maintenance
      const isRecitationUrl = url.includes('/recitation/');

      // ─── Technical & Server Errors: Global Navigation ────────────
      if (!isAuthUrl && !isRecitationUrl) {
        if (status === 500 || errorCode === ErrorCode.InternalServerError) {
          console.error('Server error:', error.message);
          router.navigate(['/server-error']);
          return throwError(() => error);
        } else if (status === 503 || status === 0 || errorCode === ErrorCode.ServiceUnavailable) {
          router.navigate(['/maintenance']);
          return throwError(() => error);
        } else if (status === 404 || errorCode === ErrorCode.NotFound) {
          router.navigate(['/not-found']);
          return throwError(() => error);
        } else if (status === 403 || errorCode === ErrorCode.Forbidden) {
          router.navigate(['/not-found']);
          return throwError(() => error);
        }
      }

      // Auth endpoints handle their own validation & credentials errors locally
      if (isAuthUrl || isRecitationUrl) {
        return throwError(() => error);
      }

      // ─── 401: Attempt silent token refresh (for non-auth URLs) ───────────────
      if (status === 401 || errorCode === ErrorCode.Unauthorized) {
        return handle401(req, next, authService, tokenService);
      }

      return throwError(() => error);
    })
  );
};

/**
 * Handle 401 with a single-flight refresh lock.
 * Only the first 401 triggers a refresh call; concurrent 401s queue
 * and replay once the refresh resolves.
 */
function handle401(
  req: HttpRequest<any>,
  next: HttpHandlerFn,
  authService: AuthService,
  tokenService: TokenService
): Observable<any> {
  if (!isRefreshing) {
    isRefreshing = true;
    refreshTokenSubject.next(null); // Block queued requests

    return authService.refreshToken().pipe(
      switchMap((res) => {
        isRefreshing = false;
        const newToken = res?.data?.accessToken || tokenService.getAccessToken();
        refreshTokenSubject.next(newToken); // Release queued requests
        return next(addToken(req, newToken!));
      }),
      catchError((err) => {
        isRefreshing = false;
        refreshTokenSubject.next(null);
        // AuthService.refreshToken() already handles toast + redirect
        return throwError(() => err);
      })
    );
  }

  // Already refreshing — wait for the active refresh to complete
  return refreshTokenSubject.pipe(
    filter((token) => token !== null),
    take(1),
    switchMap((token) => next(addToken(req, token!)))
  );
}

/** Clone a request with the new Bearer token */
function addToken(req: HttpRequest<any>, token: string): HttpRequest<any> {
  return req.clone({
    setHeaders: {
      Authorization: `Bearer ${token}`,
    },
  });
}
