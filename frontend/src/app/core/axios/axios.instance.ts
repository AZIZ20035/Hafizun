import axios, { AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios';
import { environment } from '../../../environments/environment';

/**
 * Axios instance — pre-configured with base URL and default headers.
 * Use this instance everywhere instead of raw axios.
 */
const axiosInstance: AxiosInstance = axios.create({
  baseURL: environment.apiUrl,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// ─── Request Interceptor ───────────────────────────────────────────────────
// Attaches the JWT Bearer token to every outgoing request
axiosInstance.interceptors.request.use(
  (config) => {
    const token =
      typeof window !== 'undefined'
        ? sessionStorage.getItem('token') || localStorage.getItem('token')
        : null;
    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Response Interceptor ──────────────────────────────────────────────────
// Handles global errors: 401 → clear token, 403/500 → log
axiosInstance.interceptors.response.use(
  (response: AxiosResponse) => response,
  (error) => {
    const status = error.response?.status;
    const url = String(error.config?.url ?? '').toLowerCase();
    const isAuthUrl =
      url.includes('login') ||
      url.includes('register') ||
      url.includes('confirm-email') ||
      url.includes('google/');

    if (status === 401 && !isAuthUrl) {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('token');
        sessionStorage.removeItem('token');
        window.location.href = '/auth/login';
      }
    }
    if (status === 403 && !isAuthUrl) {
      window.location.href = '/forbidden';
    }
    return Promise.reject(error);
  }
);

export default axiosInstance;
