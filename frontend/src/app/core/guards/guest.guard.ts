import { inject } from '@angular/core';
import {
  CanActivateFn,
  CanActivateChildFn,
  CanMatchFn,
  Router,
  UrlTree,
} from '@angular/router';
import { Observable, of } from 'rxjs';
import { map, catchError } from 'rxjs/operators';
import { AuthService } from '@core/services/auth.service';
import { TokenService } from '@core/services/token.service';

/**
 * Guest Guard (No-Auth Guard).
 * Protects guest-only routes (login, register) from already authenticated users.
 * 
 * Flow:
 * 1. If user has a valid (non-expired) Access Token -> redirect to /app/today.
 * 2. If no Access Token and no Refresh Token -> allow access to login/register.
 * 3. If no Access Token but a Refresh Token exists -> attempt silent refresh.
 *    - On success: user is authenticated, redirect to /app/today.
 *    - On failure: allow guest access to login/register.
 */
function checkGuest(): Observable<boolean | UrlTree> | boolean | UrlTree {
  const authService = inject(AuthService);
  const tokenService = inject(TokenService);
  const router = inject(Router);

  // 1. If user has valid Access Token, redirect to application dashboard
  const accessToken = tokenService.getAccessToken();
  if (accessToken) {
    return router.createUrlTree(['/app/today']);
  }

  // 2. If no Refresh Token, user is genuinely a guest
  const refreshToken = tokenService.getRefreshToken();
  if (!refreshToken) {
    return true;
  }

  // 3. Access token missing/expired but refresh token exists -> check if session can be refreshed
  return authService.refreshToken().pipe(
    map((res) => {
      const success = res?.success ?? res?.isSuccess;
      if (success && res.data?.accessToken && res.data?.refreshToken) {
        return router.createUrlTree(['/app/today']);
      }
      return true; // Refresh unsuccessful/cleared, allow guest access to login
    }),
    catchError(() => {
      return of(true); // Refresh errored/cleared, allow guest access to login
    })
  );
}

export const guestGuard: CanActivateFn = () => checkGuest();
export const guestChildGuard: CanActivateChildFn = () => checkGuest();
export const guestMatchGuard: CanMatchFn = () => checkGuest();
