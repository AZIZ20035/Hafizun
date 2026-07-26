import { Injectable, inject, signal, computed } from '@angular/core';
import { AuthService } from './auth.service';
import { ApiService } from '@core/http/api.service';
import { AuthUser } from '@shared/models/auth.model';
import { ApiResponse } from '@shared/models/api-response.model';
import { ViewProfileResponse, ProfileState, EditProfileRequest } from '@shared/models/profile.model';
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
  private readonly AVATAR_KEY = 'hafizun_user_avatar';
  private readonly PREFS_KEY = 'hafizun_user_preferences';

  /** Custom uploaded profile avatar image (Base64 or URL) */
  avatarUrl = signal<string | null>(this.loadStoredAvatar());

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
    const avatar = this.avatarUrl();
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

    // Avatar priority: custom user-set avatar > backend profileImageUrl > JWT profileImg
    const rawAvatar = avatar || backend?.profileImageUrl || user?.profileImg || null;
    const resolvedAvatar = this.normalizeImageUrl(rawAvatar);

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

            // Keep sidebar/header avatar in sync with backend photo
            if (res.data.profileImageUrl) {
              const normalized = this.normalizeImageUrl(res.data.profileImageUrl);
              // Prefer backend photo over a stale local placeholder when no custom upload is stored
              if (!this.loadStoredAvatar() && normalized) {
                this.avatarUrl.set(normalized);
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
            this.avatarUrl.set(normalized);
            if (typeof window !== 'undefined') {
              localStorage.removeItem(this.AVATAR_KEY);
            }
          }
        }
      })
    );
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

  private normalizeImageUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:image/')) {
      return url; // Already an absolute URL or base64
    }
    
    // Convert backslashes to forward slashes just in case
    const normalizedPath = url.replace(/\\/g, '/');
    const pathWithSlash = normalizedPath.startsWith('/') ? normalizedPath : `/${normalizedPath}`;
    
    // Extract base server URL from environment.apiUrl (remove /api)
    const baseUrl = environment.apiUrl.replace(/\/api\/?$/, '');
    
    return `${baseUrl}${pathWithSlash}`;
  }
}
