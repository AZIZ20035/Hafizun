import { Injectable, inject } from '@angular/core';
import { ApiService } from '@core/http/api.service';
import { Observable } from 'rxjs';
import { CreatePlanRequest, CreatePlanResponse } from '../models/plan-wizard.models';
import { ApiResponse } from '@shared/models/api-response.model';
import { HttpParams } from '@angular/common/http';

@Injectable({
  providedIn: 'root'
})
export class PlanService {
  private readonly api = inject(ApiService);

  createPlan(payload: CreatePlanRequest): Observable<ApiResponse<CreatePlanResponse>> {
    return this.api.post<ApiResponse<CreatePlanResponse>>('plans', payload);
  }

  getPlans(): Observable<ApiResponse<any>> {
    return this.api.get<ApiResponse<any>>('plans');
  }

  getReviewTasks(planId: string, pageNumber: number = 1, pageSize: number = 10): Observable<ApiResponse<any>> {
    const params = new HttpParams()
      .set('pageNumber', pageNumber.toString())
      .set('pageSize', pageSize.toString());
    return this.api.get<ApiResponse<any>>(`plans/${planId}/review-tasks`, params);
  }
}
