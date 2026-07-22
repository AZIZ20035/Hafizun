import { Injectable, inject, signal, computed } from '@angular/core';
import { AuthService } from './auth.service';
import { AuthUser } from '@shared/models/auth.model';

export interface UserPreferences {
  fontSize: 'sm' | 'md' | 'lg' | 'xl';
  quranScript: 'hafs' | 'uthmani' | 'indopak';
  audioQuality: 'standard' | 'high';
  autoPlayAudio: boolean;
  profileVisibility: 'public' | 'private';
  enable2FA: boolean;
  notificationsEnabled: boolean;
}

const DEFAULT_PREFERENCES: UserPreferences = {
  fontSize: 'md',
  quranScript: 'uthmani',
  audioQuality: 'high',
  autoPlayAudio: true,
  profileVisibility: 'public',
  enable2FA: false,
  notificationsEnabled: true,
};

@Injectable({
  providedIn: 'root',
})
export class UserProfileService {
  private readonly authService = inject(AuthService);
  private readonly AVATAR_KEY = 'hafizun_user_avatar';
  private readonly PREFS_KEY = 'hafizun_user_preferences';

  /** Custom uploaded profile avatar image (Base64 or URL) */
  avatarUrl = signal<string | null>(this.loadStoredAvatar());

  /** User preferences state */
  preferences = signal<UserPreferences>(this.loadStoredPreferences());

  /** Combined profile state computed from AuthService user + custom avatar */
  userProfile = computed(() => {
    const user = this.authService.currentUser();
    const avatar = this.avatarUrl();

    const fullName = user?.fullName || 'أحمد محمد';
    const initials = this.calculateInitials(fullName);

    return {
      id: user?.id || 'usr_demo_123',
      fullName,
      userName: user?.userName || 'ahmed_hafiz',
      email: user?.email || 'ahmed@hafizun.com',
      avatarUrl: avatar || user?.profileImg || null,
      initials,
      roleBadge: 'حافظ مجتهد',
      joinedDate: 'رمضان 1445 هـ (مارس 2024)',
      stats: {
        completedJuz: 12,
        totalSurahs: 45,
        streakDays: 18,
        totalAudioHours: 34,
      },
    };
  });

  /** Update custom profile image */
  setAvatar(imageUrl: string | null): void {
    this.avatarUrl.set(imageUrl);
    if (typeof window !== 'undefined') {
      if (imageUrl) {
        localStorage.setItem(this.AVATAR_KEY, imageUrl);
      } else {
        localStorage.removeItem(this.AVATAR_KEY);
      }
    }
  }

  /** Update user preferences */
  updatePreferences(partial: Partial<UserPreferences>): void {
    const updated = { ...this.preferences(), ...partial };
    this.preferences.set(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem(this.PREFS_KEY, JSON.stringify(updated));
    }
  }

  // ─── Private Helpers ─────────────────────────────────────

  private loadStoredAvatar(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(this.AVATAR_KEY);
  }

  private loadStoredPreferences(): UserPreferences {
    if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
    try {
      const stored = localStorage.getItem(this.PREFS_KEY);
      return stored ? { ...DEFAULT_PREFERENCES, ...JSON.parse(stored) } : DEFAULT_PREFERENCES;
    } catch {
      return DEFAULT_PREFERENCES;
    }
  }

  private calculateInitials(name: string): string {
    if (!name) return 'أح';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2);
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
}
