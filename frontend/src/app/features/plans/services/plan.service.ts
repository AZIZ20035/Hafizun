import { Injectable, inject } from '@angular/core';
import { ApiService } from '@core/http/api.service';
import { Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';
import { CreatePlanRequest, CreatePlanResponse } from '../models/plan-wizard.models';
import { PlanSummary, GetPlanDetailsResponse, PagedPlansResponse, DeletePlanResponse, GetReviewTaskMistakesResponse, PaginatedSessionsResponse, TaskRecitationResultData } from '../models/plan.models';
import { ApiResponse } from '@shared/models/api-response.model';
import { ReflectionReportData } from '../models/reflection-report.models';
import { HttpParams } from '@angular/common/http';

@Injectable({
  providedIn: 'root'
})
export class PlanService {
  private readonly api = inject(ApiService);
  private taskResultCache = new Map<string, ApiResponse<TaskRecitationResultData>>();

  createPlan(payload: CreatePlanRequest): Observable<ApiResponse<CreatePlanResponse>> {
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

  getPlanById(id: string): Observable<ApiResponse<GetPlanDetailsResponse>> {
    return this.api.get<ApiResponse<GetPlanDetailsResponse>>(`plans/${id}`);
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

  getTaskResult(taskId: string, taskType?: string, forceRefresh = false): Observable<ApiResponse<TaskRecitationResultData>> {
    const cacheKey = `${taskId}_${taskType || ''}`;
    if (!forceRefresh && this.taskResultCache.has(cacheKey)) {
      return of(this.taskResultCache.get(cacheKey)!);
    }

    let params = new HttpParams();
    if (taskType) {
      params = params.set('taskType', taskType);
    }
    return this.api.get<ApiResponse<TaskRecitationResultData>>(`plans/tasks/${taskId}/result`, params).pipe(
      tap((res) => {
        if (res && (res.isSuccess ?? (res as any).success) && res.data) {
          this.taskResultCache.set(cacheKey, res);
        }
      })
    );
  }

  clearTaskResultCache(taskId?: string): void {
    if (taskId) {
      for (const key of this.taskResultCache.keys()) {
        if (key.startsWith(taskId)) {
          this.taskResultCache.delete(key);
        }
      }
    } else {
      this.taskResultCache.clear();
    }
  }
}

