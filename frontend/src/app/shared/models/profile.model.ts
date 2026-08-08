/** Profile API response shapes matching the backend */

/**
 * Response model for GET /api/profile/details
 * Maps to the backend's ViewProfileResponse DTO.
 */
export interface ViewProfileResponse {
  fullName: string;
  userName: string;
  email: string;
  phoneNumber: string | null;
  profileImageUrl: string;
  joinedAt: string;
  hasCompletedDashboardOnboarding?: boolean;
  hasCompletedPlanWizardTour?: boolean;
  currentPlanId?: string | null;
}

/**
 * Request payload for PUT /api/profile/edit
 */
export interface EditProfileRequest {
  FullName: string;
  UserName: string;
  PhoneNumber?: string | null;
  CurrentPassword?: string | null;
  NewPassword?: string | null;
}

/**
 * Reactive state wrapper for profile data.
 * Used by UserProfileService to track loading/error/data.
 */
export interface ProfileState {
  loading: boolean;
  error: string | null;
  data: ViewProfileResponse | null;
}
