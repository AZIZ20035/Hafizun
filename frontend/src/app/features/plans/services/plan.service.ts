import { Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';
import { CreatePlanRequest, CreatePlanResponse } from '../models/plan-wizard.models';
import { PlanSummary, GetPlanDetailsResponse, PagedPlansResponse, DeletePlanResponse, GetReviewTaskMistakesResponse, PaginatedSessionsResponse } from '../models/plan.models';
import { ApiResponse } from '@shared/models/api-response.model';
import { ReflectionReportData } from '../models/reflection-report.models';
import { HttpParams } from '@angular/common/http';

@Injectable({
  providedIn: 'root'
})
export class PlanService {
  private readonly api = inject(ApiService);
  private planCache = new Map<string, { data: ApiResponse<GetPlanDetailsResponse>; timestamp: number }>();
  private readonly CACHE_TTL_MS = 60000; // 60 seconds TTL

  createPlan(payload: CreatePlanRequest): Observable<ApiResponse<CreatePlanResponse>> {
    this.invalidatePlanCache();
    return this.api.post<ApiResponse<CreatePlanResponse>>('plans', payload);
  }

  getPlans(page: number = 1, pageSize: number = 9): Observable<ApiResponse<PagedPlansResponse>> {
    return this.getAllPlans({ page, pageSize });
  }

  getReviewTasks(planId: string, pageNumber: number = 1, pageSize: number = 10): Observable<ApiResponse<any>> {
    const params = new HttpParams()
      .set('pageNumber', pageNumber.toString())
      .set('pageSize', pageSize.toString());
    return this.api.get<ApiResponse<any>>(`plans/${planId}/review-tasks`, params);
  }

  editPlan(id: string, payload: CreatePlanRequest): Observable<ApiResponse<GetPlanDetailsResponse>> {
    this.invalidatePlanCache(id);
    return this.api.put<ApiResponse<GetPlanDetailsResponse>>(`plans/${id}`, payload);
  }

  getAllPlans(params?: {
    search?: string;
    status?: string;
    remainingWeeksFilter?: string;
    sortBy?: string;
    sortDirection?: string;
    page?: number;
    pageSize?: number;
  }): Observable<ApiResponse<PagedPlansResponse>> {
    let httpParams = new HttpParams();
    if (params) {
      if (params.search) {
        httpParams = httpParams.set('search', params.search);
      }
      if (params.status !== undefined && params.status !== '') {
        httpParams = httpParams.set('status', params.status);
      }
      if (params.remainingWeeksFilter) {
        httpParams = httpParams.set('remainingWeeksFilter', params.remainingWeeksFilter);
      }
      if (params.sortBy) {
        httpParams = httpParams.set('sortBy', params.sortBy);
      }
      if (params.sortDirection) {
        httpParams = httpParams.set('sortDirection', params.sortDirection);
      }
      if (params.page) {
        httpParams = httpParams.set('page', params.page.toString());
      }
      if (params.pageSize) {
        httpParams = httpParams.set('pageSize', params.pageSize.toString());
      }
    }
    return this.api.get<ApiResponse<PagedPlansResponse>>('plans', httpParams);
  }

  getPlanById(id: string, forceRefresh = false): Observable<ApiResponse<GetPlanDetailsResponse>> {
    const cached = this.planCache.get(id);
    const now = Date.now();
    if (!forceRefresh && cached && (now - cached.timestamp < this.CACHE_TTL_MS)) {
      return of(cached.data);
    }
    return this.api.get<ApiResponse<GetPlanDetailsResponse>>(`plans/${id}`).pipe(
      tap((res: ApiResponse<GetPlanDetailsResponse>) => {
        const isSuccess = res && (res.isSuccess ?? res.success);
        if (isSuccess && res.data) {
          this.planCache.set(id, { data: res, timestamp: Date.now() });
        }
      })
    );
  }

  invalidatePlanCache(id?: string): void {
    if (id) {
      this.planCache.delete(id);
    } else {
      this.planCache.clear();
    }
  }

  getReflectionReport(planId: string): Observable<ApiResponse<ReflectionReportData>> {
    return this.api.get<ApiResponse<ReflectionReportData>>(`plans/${planId}/reflection-report`);
  }

  deletePlan(id: string): Observable<ApiResponse<DeletePlanResponse>> {
    return this.api.delete<ApiResponse<DeletePlanResponse>>(`plans/${id}`);
  }

  getReviewTaskMistakes(taskId: string): Observable<ApiResponse<GetReviewTaskMistakesResponse>> {
    return this.api.get<ApiResponse<GetReviewTaskMistakesResponse>>(`plans/review-tasks/${taskId}/mistakes`);
  }

  getSessionHistory(planId: string, pageNumber: number = 1, pageSize: number = 10): Observable<ApiResponse<PaginatedSessionsResponse>> {
    const params = new HttpParams()
      .set('pageNumber', pageNumber.toString())
      .set('pageSize', pageSize.toString());
    return this.api.get<ApiResponse<PaginatedSessionsResponse>>(`plans/${planId}/sessions`, params);
  }
}

