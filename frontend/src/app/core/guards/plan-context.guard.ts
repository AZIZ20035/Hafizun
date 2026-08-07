import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { from, of } from 'rxjs';
import { map, catchError } from 'rxjs/operators';
import { ActivePlanService } from '@core/services/active-plan.service';

function isPlanGateExempt(url: string): boolean {
  return (
    url.includes('/select-plan') ||
    url.includes('/no-plans') ||
    url.includes('/guide')
  );
}

function checkPlanContext(url: string) {
  const activePlan = inject(ActivePlanService);
  const router = inject(Router);

  if (isPlanGateExempt(url)) {
    return true;
  }

  return from(activePlan.resolveContext()).pipe(
    map((state) => {
      if (state === 'ok') return true;
      if (state === 'no-plans') {
        return router.createUrlTree(['/app/no-plans']);
      }
      return router.createUrlTree(['/app/select-plan']);
    }),
    catchError(() => of(router.createUrlTree(['/app/select-plan']))),
  );
}

export const planContextGuard: CanActivateFn = (_route, state) =>
  checkPlanContext(state.url);

export const planContextChildGuard: CanActivateChildFn = (_route, state) =>
  checkPlanContext(state.url);
