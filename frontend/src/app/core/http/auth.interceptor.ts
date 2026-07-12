import { HttpInterceptorFn } from '@angular/common/http';

/**
 * Attaches the JWT Bearer token from localStorage to every outgoing request.
 * Replace 'token' key if you use a different storage key.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = localStorage.getItem('token');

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
