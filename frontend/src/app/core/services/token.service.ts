import { Injectable } from '@angular/core';
import { AuthUser } from '@shared/models/auth.model';

@Injectable({
  providedIn: 'root',
})
export class TokenService {
  private readonly TOKEN_KEY = 'token';

  /**
   * Stores the JWT token securely based on the user's preference.
   * If rememberMe is true, stores in localStorage (persists across sessions).
   * If rememberMe is false, stores in sessionStorage (cleared when browser/tab is closed).
   */
  setToken(token: string, rememberMe: boolean = true): void {
    if (!token || typeof window === 'undefined') return;

    if (rememberMe) {
      localStorage.setItem(this.TOKEN_KEY, token);
      sessionStorage.removeItem(this.TOKEN_KEY);
    } else {
      sessionStorage.setItem(this.TOKEN_KEY, token);
      localStorage.removeItem(this.TOKEN_KEY);
    }
  }

  /**
   * Retrieves the token from sessionStorage or localStorage.
   * Validates expiration against the 'exp' claim in the JWT.
   * If expired, automatically removes the token from storage.
   */
  getToken(): string | null {
    if (typeof window === 'undefined') return null;

    const token =
      sessionStorage.getItem(this.TOKEN_KEY) ||
      localStorage.getItem(this.TOKEN_KEY);

    if (!token) return null;

    if (this.isTokenExpired(token)) {
      this.removeToken();
      return null;
    }

    return token;
  }

  /**
   * Checks whether a valid, non-expired token exists.
   */
  hasToken(): boolean {
    return !!this.getToken();
  }

  /**
   * Clears the stored token from both storage areas.
   */
  removeToken(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(this.TOKEN_KEY);
    sessionStorage.removeItem(this.TOKEN_KEY);
  }

  /**
   * Decodes the JWT payload safely and extracts user information.
   */
  getUserFromToken(): AuthUser | null {
    const token = this.getToken();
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
      };
    } catch {
      return null;
    }
  }

  /**
   * Checks whether the JWT token has expired based on the 'exp' claim.
   */
  private isTokenExpired(token: string): boolean {
    try {
      const payload = this.decodeJwtPayload(token);
      if (payload && typeof payload.exp === 'number') {
        const currentTime = Math.floor(Date.now() / 1000);
        return payload.exp < currentTime;
      }
      return false;
    } catch {
      return true;
    }
  }

  /**
   * Helper to decode Base64Url encoded JWT payload.
   */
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
