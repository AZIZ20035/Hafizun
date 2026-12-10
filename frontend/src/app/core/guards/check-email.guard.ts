import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

/**
 * Guard that enforces the check-email page can ONLY be entered via two paths:
 * 1. Clicking the action button in the unconfirmed email toast (`ToastContainerComponent.onAction`).
 * 2. Directly after successful registration (`RegisterComponent.onSubmit`).
 * 
 * Any other navigation attempts (direct URL bar entry, bookmarks, random links) are redirected to login.
 */
export const checkEmailGuard: CanActivateFn = () => {
  const router = inject(Router);

  const currentNav = router.getCurrentNavigation();
  const hasAllowedState =
    currentNav?.extras?.state?.['allowedCheckEmail'] === true ||
    (typeof history !== 'undefined' && history.state?.['allowedCheckEmail'] === true);

  const hasAllowedSession =
    typeof window !== 'undefined' &&
    sessionStorage.getItem('check_email_authorized') === 'true';

  if (hasAllowedState || hasAllowedSession) {
    return true;
  }

  return router.createUrlTree(['/auth/login']);
};
