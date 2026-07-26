import { Component, OnInit, AfterViewInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterOutlet, RouterLink, NavigationEnd } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { BottomNavComponent } from '../bottom-nav/bottom-nav.component';
import { ThemeService } from '../../services/theme.service';
import { UserProfileService } from '@core/services/user-profile.service';
import { OnboardingService } from '@features/onboarding/services/onboarding.service';
import { OnboardingTourOverlayComponent } from '@features/onboarding/components/onboarding-tour-overlay/onboarding-tour-overlay.component';

@Component({
  selector: 'app-dashboard-layout',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    SidebarComponent,
    BottomNavComponent,
    OnboardingTourOverlayComponent,
  ],
  templateUrl: './dashboard-layout.component.html',
})
export class DashboardLayoutComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly themeService = inject(ThemeService);
  readonly profileService = inject(UserProfileService);
  private readonly router = inject(Router);
  private readonly onboarding = inject(OnboardingService);

  currentHijriDate = '';
  private navSub?: Subscription;

  ngOnInit() {
    this.currentHijriDate = this.generateHijriDate();
    // Load profile (incl. avatar) as soon as the dashboard shell mounts,
    // so the header avatar is ready without visiting /app/profile first.
    this.profileService.fetchProfile();
    this.navSub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(() => this.tryStartPendingTour());
  }

  ngAfterViewInit(): void {
    this.tryStartPendingTour();
  }

  ngOnDestroy(): void {
    this.navSub?.unsubscribe();
  }

  private tryStartPendingTour(): void {
    if (!this.onboarding.consumePendingTour('dashboard')) return;
    // Wait for bottom-nav / sidebar / header to paint before measuring targets
    setTimeout(() => this.onboarding.startTour('dashboard'), 160);
  }

  private generateHijriDate(): string {
    try {
      const options = {
        calendar: 'islamic-umalqura',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        weekday: 'long',
      } as Intl.DateTimeFormatOptions;
      const formatter = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', options);
      return formatter.format(new Date());
    } catch {
      return 'الاثنين، ٢٣ ربيع الأول ١٤٤٨ هـ';
    }
  }
}
