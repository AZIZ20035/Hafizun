import { Injectable } from '@angular/core';
import { AuthUser } from '@shared/models/auth.model';

@Injectable({
  providedIn: 'root',
})
export class TokenService {
  private readonly REFRESH_TOKEN_KEY = 'refresh_token';

  /**
   * Access token is stored in-memory ONLY for XSS protection.
   * It is lost on page reload — restored via silent refresh.
   */
  private accessToken: string | null = null;

  // ─── Access Token (in-memory) ─────────────────────────────

  /** Store access token in memory */
  setAccessToken(token: string): void {
    this.accessToken = token || null;
  }

  /** Read access token from memory */
  getAccessToken(): string | null {
    if (!this.accessToken) return null;

    if (this.isTokenExpired(this.accessToken)) {
      this.accessToken = null;
      return null;
    }

    return this.accessToken;
  }

  // ─── Refresh Token (persistent storage) ───────────────────

  /**
   * Store refresh token based on rememberMe preference.
   * - rememberMe=true  → localStorage  (persists across browser sessions)
   * - rememberMe=false → sessionStorage (cleared when tab closes)
   */
  setRefreshToken(token: string, rememberMe: boolean = true): void {
    if (!token || typeof window === 'undefined') return;

    if (rememberMe) {
      localStorage.setItem(this.REFRESH_TOKEN_KEY, token);
      sessionStorage.removeItem(this.REFRESH_TOKEN_KEY);
    } else {
      sessionStorage.setItem(this.REFRESH_TOKEN_KEY, token);
      localStorage.removeItem(this.REFRESH_TOKEN_KEY);
    }
  }

  /** Read refresh token from storage */
  getRefreshToken(): string | null {
    if (typeof window === 'undefined') return null;

    return (
      sessionStorage.getItem(this.REFRESH_TOKEN_KEY) ||
      localStorage.getItem(this.REFRESH_TOKEN_KEY)
    );
  }

  // ─── Combined Operations ──────────────────────────────────

  /**
   * Store both tokens at once.
   * Access token → memory, Refresh token → storage.
   */
  setTokens(accessToken: string, refreshToken: string, rememberMe: boolean = true): void {
    this.setAccessToken(accessToken);
    this.setRefreshToken(refreshToken, rememberMe);
  }

  /** Check if we have any usable auth state (access token OR refresh token for restore) */
  hasTokens(): boolean {
    return !!this.getAccessToken() || !!this.getRefreshToken();
  }

  /** Clear all auth tokens */
  removeTokens(): void {
    this.accessToken = null;
    if (typeof window === 'undefined') return;
    localStorage.removeItem(this.REFRESH_TOKEN_KEY);
    sessionStorage.removeItem(this.REFRESH_TOKEN_KEY);
  }

  /**
   * Detect whether a refresh token is in localStorage (rememberMe)
   * vs sessionStorage (session-only). Used to preserve the choice across refreshes.
   */
  isRememberMe(): boolean {
    if (typeof window === 'undefined') return false;
    return !!localStorage.getItem(this.REFRESH_TOKEN_KEY);
  }

  // ─── User Extraction ──────────────────────────────────────

  /** Decode the JWT payload and extract user information */
  getUserFromToken(): AuthUser | null {
    const token = this.getAccessToken();
    if (!token) return null;

    try {
      const payload = this.decodeJwtPayload(token);
      if (!payload) return null;

      return {
        id:
          payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier'] ||
          payload['nameid'] ||
          payload['id'] ||
          '',
        fullName:
          payload['FullName'] ||
          payload['fullName'] ||
          payload['name'] ||
          '',
        userName:
          payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'] ||
          payload['unique_name'] ||
          payload['userName'] ||
          '',
        email:
          payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'] ||
          payload['email'] ||
          '',
        profileImg:
          payload['ProfileImageUrl'] ||
          payload['profileImageUrl'] ||
          payload['profileImg'] ||
          payload['picture'] ||
          payload['avatar'] ||
          undefined,
        phoneNumber:
          payload['PhoneNumber'] ||
          payload['phoneNumber'] ||
          payload['phone_number'] ||
          undefined,
        createdAt:
          payload['CreatedAt'] ||
          payload['createdAt'] ||
          undefined,
      };
    } catch {
      return null;
    }
  }

  // ─── Backward Compatibility (deprecated) ──────────────────

  /** @deprecated Use setTokens() instead */
  setToken(token: string, rememberMe: boolean = true): void {
    this.setAccessToken(token);
  }

  /** @deprecated Use getAccessToken() instead */
  getToken(): string | null {
    return this.getAccessToken();
  }

  /** @deprecated Use hasTokens() instead */
  hasToken(): boolean {
    return this.hasTokens();
  }

  /** @deprecated Use removeTokens() instead */
  removeToken(): void {
    this.removeTokens();
  }

  // ─── Private Helpers ──────────────────────────────────────

  /** Check whether a JWT has expired based on its `exp` claim.
   *  Treat tokens as expired 60s early so navigation/API can refresh before hard 401s. */
  private isTokenExpired(token: string): boolean {
    try {
      const payload = this.decodeJwtPayload(token);
      if (payload && typeof payload.exp === 'number') {
        const currentTime = Math.floor(Date.now() / 1000);
        const skewSeconds = 60;
        return payload.exp <= currentTime + skewSeconds;
      }
      return false;
    } catch {
      return true;
    }
  }

  /** Decode a Base64Url-encoded JWT payload section */
  private decodeJwtPayload(token: string): any {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    let base64Url = parts[1];
    let base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }

    const decoded = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );

    return JSON.parse(decoded);
  }
}
