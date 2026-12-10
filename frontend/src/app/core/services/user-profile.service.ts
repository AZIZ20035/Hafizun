import { Injectable, inject, signal, computed } from '@angular/core';
import { AuthService } from './auth.service';
import { ApiService } from '@core/http/api.service';
import { AuthUser } from '@shared/models/auth.model';
import { ApiResponse } from '@shared/models/api-response.model';
import { ViewProfileResponse, ProfileState, EditProfileRequest } from '@shared/models/profile.model';
import { OnboardingService } from '@features/onboarding/services/onboarding.service';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface UserPreferences {
  fontSize: 'sm' | 'md' | 'lg' | 'xl';
  quranScript: 'hafs' | 'uthmani' | 'indopak';
  audioQuality: 'standard' | 'high';
  autoPlayAudio: boolean;
  profileVisibility: 'public' | 'private';
  notificationsEnabled: boolean;
}

const DEFAULT_PREFERENCES: UserPreferences = {
  fontSize: 'md',
  quranScript: 'uthmani',
  audioQuality: 'high',
  autoPlayAudio: true,
  profileVisibility: 'public',
  notificationsEnabled: true,
};

@Injectable({
  providedIn: 'root',
})
export class UserProfileService {
  private readonly authService = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly onboarding = inject(OnboardingService);
  private readonly AVATAR_KEY = 'hafizun_user_avatar';
  private readonly PREFS_KEY = 'hafizun_user_preferences';

  /** Custom uploaded profile avatar image (Base64 or URL) */
  avatarUrl = signal<string | null>(this.loadStoredAvatar());

  /** After a failed <img> load, hide avatar until a new URL is set */
  private avatarSuppressed = signal(false);
  private lastFailedAvatarUrl = signal<string | null>(null);

  /** User preferences state */
  preferences = signal<UserPreferences>(this.loadStoredPreferences());

  /** Backend profile API state (loading / error / data) */
  private profileState = signal<ProfileState>({
    loading: false,
    error: null,
    data: null,
  });

  /** Derived loading signal for templates */
  profileLoading = computed(() => this.profileState().loading);

  /** Derived error signal for templates */
  profileError = computed(() => this.profileState().error);

  /** Combined profile state computed from backend API data → JWT claims fallback → defaults */
  userProfile = computed(() => {
    const user = this.authService.currentUser();
    const storedAvatar = this.avatarUrl();
    const backend = this.profileState().data;

    // Backend API data takes priority over JWT claims
    const fullName = backend?.fullName || user?.fullName || '';
    const userName = backend?.userName || user?.userName || '';
    const email = backend?.email || user?.email || '';
    const phoneNumber = backend?.phoneNumber || user?.phoneNumber || '';

    const initials = this.calculateInitials(fullName);
    const rawJoinedDate = backend?.joinedAt || user?.createdAt;
    const joinedDate = rawJoinedDate
      ? this.formatJoinedDate(rawJoinedDate)
      : '';

    // Avatar priority:
    // 1) Pending local data-URL upload
    // 2) Backend profile photo (source of truth after login)
    // 3) Stored custom/preset URL
    // 4) JWT claim
    const backendAvatar = this.normalizeImageUrl(backend?.profileImageUrl);
    const jwtAvatar = this.normalizeImageUrl(user?.profileImg);
    const localAvatar = this.normalizeImageUrl(storedAvatar);

    let resolvedAvatar: string | null = null;
    if (localAvatar?.startsWith('data:image/')) {
      resolvedAvatar = localAvatar;
    } else {
      resolvedAvatar = backendAvatar || localAvatar || jwtAvatar;
    }

    if (this.avatarSuppressed()) {
      resolvedAvatar = null;
    } else if (
      resolvedAvatar &&
      this.lastFailedAvatarUrl() &&
      this.urlsMatch(resolvedAvatar, this.lastFailedAvatarUrl()!)
    ) {
      resolvedAvatar = null;
    }

    return {
      id: user?.id || '',
      fullName,
      userName,
      email,
      phoneNumber,
      avatarUrl: resolvedAvatar,
      initials,
      roleBadge: 'حافظ مجتهد',
      joinedDate,
      createdAt: user?.createdAt || null,
      stats: {
        completedJuz: 12,
        totalSurahs: 45,
        streakDays: 18,
        totalAudioHours: 34,
      },
    };
  });

  // ─── Profile API ──────────────────────────────────────────

  /**
   * Fetch profile details from the backend.
   * GET /api/profile/details
   * Updates the profileState signal with loading/error/data.
   */
  fetchProfile(): void {
    // Prevent duplicate fetches while already loading
    if (this.profileState().loading) return;

    this.profileState.update((state) => ({
      ...state,
      loading: true,
      error: null,
    }));

    this.api
      .get<ApiResponse<ViewProfileResponse>>('profile/details')
      .subscribe({
        next: (res) => {
          const success = res?.success ?? res?.isSuccess;
          if (success && res.data) {
            this.profileState.set({
              loading: false,
              error: null,
              data: res.data,
            });

            const userId = this.authService.currentUser()?.id;
            if (userId) {
              this.onboarding.applyFromProfile(userId, res.data);
            }

            // Keep sidebar/header avatar in sync with backend photo
            if (res.data.profileImageUrl) {
              const normalized = this.normalizeImageUrl(res.data.profileImageUrl);
              if (normalized) {
                const failed = this.lastFailedAvatarUrl();
                if (failed && this.urlsMatch(normalized, failed)) {
                  // Same broken URL — keep initials fallback
                  this.avatarSuppressed.set(true);
                  this.avatarUrl.set(null);
                } else {
                  this.avatarSuppressed.set(false);
                  this.avatarUrl.set(normalized);
                }
                if (typeof window !== 'undefined') {
                  localStorage.removeItem(this.AVATAR_KEY);
                }
              }
            } else {
              // No backend photo — don't keep a broken local URL around
              this.avatarUrl.set(null);
              if (typeof window !== 'undefined') {
                localStorage.removeItem(this.AVATAR_KEY);
              }
            }
          } else {
            this.profileState.set({
              loading: false,
              error: res?.message || 'فشل في جلب بيانات الملف الشخصي.',
              data: null,
            });
          }
        },
        error: (err) => {
          // 401 and 404 are handled globally by the error interceptor
          // (redirect to login or not-found). We just update local state here.
          const message =
            err?.error?.message || 'حدث خطأ أثناء جلب بيانات الملف الشخصي.';
          this.profileState.set({
            loading: false,
            error: message,
            data: this.profileState().data, // Keep stale data if available
          });
        },
      });
  }

  /** Force re-fetch profile from backend */
  refreshProfile(): void {
    this.fetchProfile();
  }

  /**
   * Update profile details.
   * PUT /api/profile/edit
   */
  editProfile(data: EditProfileRequest): Observable<ApiResponse<ViewProfileResponse>> {
    return this.api.put<ApiResponse<ViewProfileResponse>>('profile/edit', data).pipe(
      tap((res) => {
        const success = res?.success ?? res?.isSuccess;
        if (success && res.data) {
          this.profileState.update((state) => {
            let newPhotoUrl = res.data!.profileImageUrl;
            
            // If the backend returns a URL that matches our currently cache-busted URL, keep the cache-busted version so the image doesn't flash or disappear
            if (newPhotoUrl && state.data?.profileImageUrl && state.data.profileImageUrl.includes(newPhotoUrl)) {
              newPhotoUrl = state.data.profileImageUrl;
            }

            return {
              ...state,
              data: { ...res.data!, profileImageUrl: newPhotoUrl },
              error: null,
            };
          });
        }
      })
    );
  }

  // ─── Avatar ───────────────────────────────────────────────

  /** Update custom profile image */
  setAvatar(imageUrl: string | null): void {
    this.lastFailedAvatarUrl.set(null);
    this.avatarSuppressed.set(false);
    this.avatarUrl.set(imageUrl);
    if (typeof window !== 'undefined') {
      if (imageUrl) {
        localStorage.setItem(this.AVATAR_KEY, imageUrl);
      } else {
        localStorage.removeItem(this.AVATAR_KEY);
      }
    }
  }

  /**
   * Change profile photo.
   * PUT /api/profile/image
   */
  changeProfilePhoto(file: File): Observable<ApiResponse<{ profilePhotoUrl: string }>> {
    const formData = new FormData();
    formData.append('ProfilePhoto', file);

    return this.api.put<ApiResponse<{ profilePhotoUrl: string }>>('profile/image', formData).pipe(
      tap((res) => {
        const success = res?.success ?? res?.isSuccess;
        if (success && res.data?.profilePhotoUrl) {
          // Append timestamp to bust browser cache
          const urlWithCacheBuster = res.data.profilePhotoUrl.includes('?')
            ? `${res.data.profilePhotoUrl}&t=${Date.now()}`
            : `${res.data.profilePhotoUrl}?t=${Date.now()}`;

          const normalized = this.normalizeImageUrl(urlWithCacheBuster);

          // Update backend profile cache when we already have details
          this.profileState.update((state) => ({
            ...state,
            data: state.data
              ? { ...state.data, profileImageUrl: urlWithCacheBuster }
              : state.data,
            error: null,
          }));

          // Update the live avatar signal immediately (sidebar + profile)
          if (normalized) {
            this.lastFailedAvatarUrl.set(null);
            this.avatarSuppressed.set(false);
            this.avatarUrl.set(normalized);
            if (typeof window !== 'undefined') {
              localStorage.removeItem(this.AVATAR_KEY);
            }
          }
        }
      })
    );
  }

  /** Clear broken / unreachable avatar so UI can fall back to initials */
  clearBrokenAvatar(): void {
    const failed =
      this.normalizeImageUrl(this.avatarUrl()) ||
      this.normalizeImageUrl(this.profileState().data?.profileImageUrl) ||
      null;

    this.lastFailedAvatarUrl.set(failed);
    this.avatarSuppressed.set(true);
    this.avatarUrl.set(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem(this.AVATAR_KEY);
    }
    this.profileState.update((state) => {
      if (!state.data) return state;
      return {
        ...state,
        data: { ...state.data, profileImageUrl: '' },
      };
    });
  }

  // ─── Preferences ──────────────────────────────────────────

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
    if (!name) return '';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2);
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  private formatJoinedDate(dateStr: string): string {
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return dateStr;
      
      // Use Intl.DateTimeFormat to convert the date to Hijri (Islamic calendar)
      return new Intl.DateTimeFormat('ar-SA-u-ca-islamic', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }).format(date);
    } catch {
      return dateStr;
    }
  }

  private urlsMatch(a: string, b: string): boolean {
    const strip = (u: string) => u.trim().split('?')[0].replace(/\/+$/, '').toLowerCase();
    return strip(a) === strip(b);
  }

  private normalizeImageUrl(url: string | null | undefined): string | null {
    if (url == null) return null;

    let cleaned = String(url).trim().replace(/\\/g, '/');
    if (
      !cleaned ||
      cleaned === 'null' ||
      cleaned === 'undefined' ||
      cleaned === 'string' ||
      cleaned === '-'
    ) {
      return null;
    }

    // data: / blob: URLs stay as-is
    if (cleaned.startsWith('data:image/') || cleaned.startsWith('blob:')) {
      return cleaned;
    }

    // Absolute http(s) — keep host, just normalize separators already done
    if (/^https?:\/\//i.test(cleaned)) {
      return cleaned;
    }

    // Protocol-relative
    if (cleaned.startsWith('//')) {
      return `https:${cleaned}`;
    }

    // Strip ASP.NET content-root prefixes
    cleaned = cleaned
      .replace(/^~\/?/, '')
      .replace(/^wwwroot\/?/i, '')
      .replace(/^content\/?/i, '');

    const pathWithSlash = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
    const baseUrl = environment.apiUrl.replace(/\/api\/?$/, '');

    return `${baseUrl}${pathWithSlash}`;
  }
}
