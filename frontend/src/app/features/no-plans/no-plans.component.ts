import { Component, OnInit, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '@core/services/auth.service';
import { UserProfileService } from '@core/services/user-profile.service';

@Component({
  selector: 'app-no-plans',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './no-plans.component.html',
  styleUrls: ['../select-plan/select-plan.component.css'],
})
export class NoPlansComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly profile = inject(UserProfileService);

  readonly firstName = computed(() => {
    const name =
      this.profile.userProfile().fullName ||
      this.auth.currentUser()?.fullName ||
      '';
    return name.trim().split(/\s+/)[0] || 'حافظ';
  });

  ngOnInit(): void {
    this.profile.fetchProfile();
  }
}
