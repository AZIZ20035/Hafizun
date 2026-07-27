import { Injectable, inject } from '@angular/core';
import { ApiService } from '@core/http/api.service';
import { Observable } from 'rxjs';
import { CreatePlanRequest, CreatePlanResponse } from '../models/plan-wizard.models';
import { PlanSummary, GetPlanDetailsResponse } from '../models/plan.models';
import { ApiResponse } from '@shared/models/api-response.model';

@Injectable({
  providedIn: 'root'
})
export class PlanService {
  private readonly api = inject(ApiService);

  createPlan(payload: CreatePlanRequest): Observable<ApiResponse<CreatePlanResponse>> {
    return this.api.post<ApiResponse<CreatePlanResponse>>('plans', payload);
  }

  getAllPlans(): Observable<ApiResponse<PlanSummary[]>> {
    return this.api.get<ApiResponse<PlanSummary[]>>('plans');
  }

  getPlanById(id: string): Observable<ApiResponse<GetPlanDetailsResponse>> {
    return this.api.get<ApiResponse<GetPlanDetailsResponse>>(`plans/${id}`);
  }
}
