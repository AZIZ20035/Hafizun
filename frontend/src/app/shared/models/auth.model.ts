/** Auth request / response shapes matching the backend */
import { ErrorCode, ApiResponse } from './api-response.model';
export type { ApiResponse };
export { ErrorCode };

export interface LoginRequest {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface RegisterRequest {
  fullName: string;
  userName: string;
  email: string;
  phoneNumber?: string;
  password: string;
}

export interface TokenData {
  accessToken: string;
  refreshToken: string;
  expiration?: string;
  user?: AuthUser;
}

export interface AuthResponse {
  accessToken?: string;
  refreshToken?: string;
  /** @deprecated legacy field — use accessToken */
  token?: string;
  expiration?: string;
  user?: AuthUser;
}

export type LoginResponse = ApiResponse<TokenData>;

export interface AuthUser {
  id: string;
  fullName: string;
  userName: string;
  email: string;
  phoneNumber?: string;
  profileImg?: string;
  createdAt?: string;
}

export interface GoogleLoginRequest {
  idToken: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface LogoutRequest {
  refreshToken: string;
}

export type RegisterResponse = ApiResponse<string>;

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  email: string;
  token: string;
  newPassword: string;
  confirmPassword: string;
}

