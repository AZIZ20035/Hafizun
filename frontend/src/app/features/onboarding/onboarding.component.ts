import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { OnboardingService } from './services/onboarding.service';

/**
 * Entry route `/app/guide`: opens the real dashboard and starts the coachmark tour.
 */
@Component({
  selector: 'app-onboarding',
  standalone: true,
  template: '',
})
export class OnboardingComponent implements OnInit {
  private readonly onboarding = inject(OnboardingService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    this.onboarding.requestTour();
    this.router.navigateByUrl('/app/today', { replaceUrl: true });
  }
}
