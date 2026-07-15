import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

/**
 * Global HTTP error handler.
 * 401 → clears token and redirects to /auth/login
 * 403 → redirects to /forbidden
 * 500 → logs server error
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      switch (error.status) {
        case 401:
          localStorage.removeItem('token');
          router.navigate(['/auth/login']);
          break;
        case 403:
          router.navigate(['/forbidden']);
          break;
        case 500:
          console.error('Server error:', error.message);
          router.navigate(['/server-error']);
          break;
        default:
          console.error('HTTP error:', error.status, error.message);
      }
      return throwError(() => error);
    })
  );
};
