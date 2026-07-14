import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet, RouterLink } from '@angular/router';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { BottomNavComponent } from '../bottom-nav/bottom-nav.component';
import { ThemeService } from '../../services/theme.service';

@Component({
  selector: 'app-dashboard-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, SidebarComponent, BottomNavComponent],
  templateUrl: './dashboard-layout.component.html',
})
export class DashboardLayoutComponent implements OnInit {
  readonly themeService = inject(ThemeService);

  currentHijriDate = '';

  ngOnInit() {
    this.currentHijriDate = this.generateHijriDate();
  }

  private generateHijriDate(): string {
    // Generate current Hijri date formatted in Arabic
    try {
      const options = { calendar: 'islamic-umalqura', day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' } as any;
      const formatter = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', options);
      return formatter.format(new Date());
    } catch {
      // Fallback Arabic date string if Intl calendar features are not fully loaded in client environment
      return 'الاثنين، ٢٣ ربيع الأول ١٤٤٨ هـ';
    }
  }
}
