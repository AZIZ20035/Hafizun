import {
  Component,
  OnInit,
  AfterViewInit,
  OnDestroy,
  HostListener,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterOutlet, RouterLink, NavigationEnd } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { BottomNavComponent } from '../bottom-nav/bottom-nav.component';
import { ThemeService } from '../../services/theme.service';
import { AuthService } from '../../services/auth.service';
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
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly onboarding = inject(OnboardingService);

  currentHijriDate = '';
  readonly settingsMenuOpen = signal(false);
  readonly showLogoutModal = signal(false);
  private navSub?: Subscription;

  ngOnInit() {
    this.currentHijriDate = this.generateHijriDate();
    this.profileService.fetchProfile();
    void this.bootstrapOnboarding();
    this.navSub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(() => {
        this.closeSettingsMenu();
        this.tryStartPendingTour();
      });
  }

  ngAfterViewInit(): void {
    this.tryStartPendingTour();
  }

  ngOnDestroy(): void {
    this.navSub?.unsubscribe();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.settingsMenuOpen()) this.closeSettingsMenu();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeSettingsMenu();
    this.closeLogoutModal();
  }

  toggleSettingsMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.settingsMenuOpen.update((open) => !open);
  }

  closeSettingsMenu(): void {
    this.settingsMenuOpen.set(false);
  }

  openLogoutModal(): void {
    this.closeSettingsMenu();
    this.showLogoutModal.set(true);
  }

  closeLogoutModal(): void {
    this.showLogoutModal.set(false);
  }

  confirmLogout(): void {
    this.showLogoutModal.set(false);
    this.authService.logout();
  }

  private async bootstrapOnboarding(): Promise<void> {
    const userId = this.authService.currentUser()?.id;
    if (!userId) return;
    await this.onboarding.syncFromApi(userId);
    if (this.onboarding.shouldAutoShow(userId, 'dashboard')) {
      this.onboarding.requestTour('dashboard');
    }
    this.tryStartPendingTour();
  }

  private tryStartPendingTour(): void {
    if (!this.onboarding.consumePendingTour('dashboard')) return;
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
      return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', options).format(new Date());
    } catch {
      return 'الاثنين، ٢٣ ربيع الأول ١٤٤٨ هـ';
    }
  }
}
