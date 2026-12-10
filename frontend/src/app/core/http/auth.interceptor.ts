import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { TokenService } from '@core/services/token.service';

/**
 * Attaches the JWT Bearer access token to every outgoing request.
 * Skips auth endpoints that don't need / shouldn't carry the token.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const tokenService = inject(TokenService);

  // Skip attaching token for auth endpoints
  const url = req.url.toLowerCase();
  const skipUrls = ['/login', '/register', '/refresh', 'auth/login', 'auth/register', 'auth/refresh'];
  const shouldSkip = skipUrls.some((skip) => url.includes(skip));

  if (shouldSkip) {
    return next(req);
  }

  const token = tokenService.getAccessToken();

  if (token) {
    const cloned = req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    });
    return next(cloned);
  }

  return next(req);
};
