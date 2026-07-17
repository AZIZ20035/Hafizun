import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { ErrorCode } from '@shared/models/api-response.model';
import { TokenService } from '@core/services/token.service';

/**
 * Global HTTP error handler.
 * Inspects both HTTP status codes and backend `errorCode` field:
 * 401 / Unauthorized → clears token and redirects to /auth/login (except auth endpoints)
 * 403 / Forbidden → redirects to /forbidden (except auth endpoints — e.g. unconfirmed email on login)
 * 404 / NotFound → redirects to /not-found (except auth endpoints)
 * 500 / InternalServerError → redirects to /server-error
 * 503 / ServiceUnavailable → redirects to /maintenance
 *
 * Auth flows (login/register/confirm-email/…) must stay on their screens and handle
 * errors locally (toast/inline), not via global error pages.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const tokenService = inject(TokenService);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      const status = error.status;
      const errorCode: number = error.error?.errorCode ?? -1;
      const url = req.url.toLowerCase();

      const isAuthUrl =
        url.includes('/login') ||
        url.includes('/register') ||
        url.includes('/confirm-email') ||
        url.includes('/google/');

      if (isAuthUrl) {
        return throwError(() => error);
      }

      if (status === 401 || errorCode === ErrorCode.Unauthorized) {
        tokenService.removeToken();
        router.navigate(['/auth/login']);
      } else if (status === 403 || errorCode === ErrorCode.Forbidden) {
        router.navigate(['/forbidden']);
      } else if (status === 404 || errorCode === ErrorCode.NotFound) {
        router.navigate(['/not-found']);
      } else if (status === 500 || errorCode === ErrorCode.InternalServerError) {
        console.error('Server error:', error.message);
        router.navigate(['/server-error']);
      } else if (status === 503 || errorCode === ErrorCode.ServiceUnavailable) {
        router.navigate(['/maintenance']);
      } else {
        console.error('HTTP error:', status, error.message);
      }

      return throwError(() => error);
    })
  );
};
