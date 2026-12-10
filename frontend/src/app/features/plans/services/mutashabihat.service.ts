import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { map, tap, shareReplay, finalize } from 'rxjs/operators';
import { ApiService } from '@core/http/api.service';
import { ApiResponse } from '@shared/models/api-response.model';
import { GetPageMutashabihatResponse } from '../models/mutashabihat.models';

@Injectable({
  providedIn: 'root',
})
export class MutashabihatService {
  private readonly api = inject(ApiService);

  /** In-memory cache for page mutashabihat */
  private readonly cache = new Map<number, GetPageMutashabihatResponse>();

  /** In-flight request deduplication map */
  private readonly inFlightRequests = new Map<number, Observable<ApiResponse<GetPageMutashabihatResponse>>>();

  /**
   * Fetches mutashabihat for a given Quran page number (1-604).
   * Returns cached data immediately if already fetched.
   * Deduplicates simultaneous in-flight requests for the same page.
   */
  getPageMutashabihat(pageNumber: number): Observable<ApiResponse<GetPageMutashabihatResponse>> {
    // 1. Check in-memory cache
    if (this.cache.has(pageNumber)) {
      const cachedData = this.cache.get(pageNumber)!;
      return of({
        success: true,
        isSuccess: true,
        data: cachedData,
        message: 'From cache',
      });
    }

    // 2. Check if a request for this page is already in flight
    if (this.inFlightRequests.has(pageNumber)) {
      return this.inFlightRequests.get(pageNumber)!;
    }

    // 3. Dispatch new API call with deduplication & caching
    const request$ = this.api.get<ApiResponse<GetPageMutashabihatResponse>>(`quran/pages/${pageNumber}/mutashabihat`).pipe(
      tap((res) => {
        const isSuccess = res.isSuccess ?? res.success;
        if (isSuccess && res.data) {
          this.cache.set(pageNumber, res.data);
        }
      }),
      finalize(() => {
        this.inFlightRequests.delete(pageNumber);
      }),
      shareReplay(1)
    );

    this.inFlightRequests.set(pageNumber, request$);
    return request$;
  }

  /**
   * Synchronously checks if a page's mutashabihat is in cache.
   */
  getCachedPage(pageNumber: number): GetPageMutashabihatResponse | undefined {
    return this.cache.get(pageNumber);
  }

  /**
   * Clears the entire cache or a specific page.
   */
  clearCache(pageNumber?: number): void {
    if (pageNumber !== undefined) {
      this.cache.delete(pageNumber);
    } else {
      this.cache.clear();
    }
  }
}
