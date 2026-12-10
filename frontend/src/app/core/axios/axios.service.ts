import { Injectable } from '@angular/core';
import { Observable, from } from 'rxjs';
import { AxiosRequestConfig } from 'axios';
import axiosInstance from './axios.instance';

/**
 * Angular-friendly Axios service.
 * Wraps axios calls in RxJS Observables so they integrate seamlessly
 * with Angular's async pipe, effects, and signal patterns.
 *
 * Usage in a feature service:
 *   return this.axios.get<Surah[]>('surahs');
 */
@Injectable({
  providedIn: 'root',
})
export class AxiosService {
  get<T>(url: string, config?: AxiosRequestConfig): Observable<T> {
    return from(axiosInstance.get<T>(url, config).then((res) => res.data));
  }

  post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Observable<T> {
    return from(axiosInstance.post<T>(url, data, config).then((res) => res.data));
  }

  put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Observable<T> {
    return from(axiosInstance.put<T>(url, data, config).then((res) => res.data));
  }

  patch<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Observable<T> {
    return from(axiosInstance.patch<T>(url, data, config).then((res) => res.data));
  }

  delete<T>(url: string, config?: AxiosRequestConfig): Observable<T> {
    return from(axiosInstance.delete<T>(url, config).then((res) => res.data));
  }
}
