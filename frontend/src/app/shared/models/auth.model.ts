/** Auth request / response shapes matching the ASP.NET Identity backend */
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

export interface AuthResponse {
  token: string;
  expiration?: string;
  user?: AuthUser;
}

export interface AuthUser {
  id: string;
  fullName: string;
  userName: string;
  email: string;
  phoneNumber?: string;
  profileImg?: string;
}

export interface GoogleLoginRequest {
  idToken: string;
}

export type RegisterResponse = ApiResponse<string>;
