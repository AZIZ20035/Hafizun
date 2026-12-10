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
 * Core authentication check function shared across guards.
 * 
 * Flow:
 * 1. Check if user currently has a valid (non-expired) Access Token in memory.
 *    If valid -> consider authenticated and allow navigation.
 * 2. If no valid Access Token, check if a Refresh Token exists in storage.
 *    If no Refresh Token either -> clear auth state and navigate to Login page.
 * 3. If Refresh Token exists -> automatically call the Refresh Token endpoint before showing Login page.
 *    - On success: store new Access Token and Refresh Token, continue to requested route.
 *    - On failure: clear all authentication data, redirect user to Login page.
 */
function checkAuth(url: string): Observable<boolean | UrlTree> | boolean | UrlTree {
  const authService = inject(AuthService);
  const tokenService = inject(TokenService);
  const router = inject(Router);

  // 1. Check if Access Token exists and is valid
  const accessToken = tokenService.getAccessToken();
  if (accessToken) {
    return true;
  }

  // 2. Check if Refresh Token exists
  const refreshToken = tokenService.getRefreshToken();
  if (!refreshToken) {
    // Clear any residual state and navigate to Login
    authService.clearSession();
    const queryParams = url && url !== '/' && url !== '/app/today' ? { returnUrl: url } : undefined;
    return router.createUrlTree(['/auth/login'], { queryParams });
  }

  // 3. Access token expired/missing but refresh token exists -> call refresh endpoint
  return authService.refreshToken().pipe(
    map((res) => {
      const success = res?.success ?? res?.isSuccess;
      if (success && res.data?.accessToken && res.data?.refreshToken) {
        return true; // New tokens stored inside AuthService.refreshToken(), continue navigation
      }
      authService.clearSession();
      return router.createUrlTree(['/auth/login']);
    }),
    catchError(() => {
      authService.clearSession();
      return of(router.createUrlTree(['/auth/login']));
    })
  );
}

export const authGuard: CanActivateFn = (route, state) => {
  return checkAuth(state.url);
};

export const authChildGuard: CanActivateChildFn = (childRoute, state) => {
  return checkAuth(state.url);
};

export const authMatchGuard: CanMatchFn = (route, segments) => {
  const url = '/' + segments.map((s) => s.path).join('/');
  return checkAuth(url);
};
