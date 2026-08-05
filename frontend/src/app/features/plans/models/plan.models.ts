export enum PlanStatus {
  Draft = 0,
  Active = 1,
  Completed = 2,
  Cancelled = 3
}

export enum Day {
  Saturday = 0,
  Sunday = 1,
  Monday = 2,
  Tuesday = 3,
  Wednesday = 4,
  Thursday = 5,
  Friday = 6
}

export interface PlanSummary {
  planId: string;
  planName: string;
  status: PlanStatus;
  startDate: string; // ISO Date String
  memorizationSessionDays: Day[];
  memorizedPagesCount: number;
  memorizationSessionCount: number;
  completedMemorizationSessionCount: number;
  reviewTaskCount: number;
  completedReviewTaskCount: number;
  remainingWeeks: number;
}

export interface PagedPlansResponse {
  items: PlanSummary[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  [PlanStatus.Draft]: 'مسودة',
  [PlanStatus.Active]: 'نشطة',
  [PlanStatus.Completed]: 'مكتملة',
  [PlanStatus.Cancelled]: 'ملغاة',
};

export enum PlanItemStatus {
  Locked = 0,
  Available = 1,
  Completed = 2
}

export enum ReviewType {
  NearReview = 0,
  FarReview = 1
}

export interface PlanMemorizationSession {
  sessionId: string;
  orderIndex: number;
  pages: number[];
  status: PlanItemStatus;
  completedAt?: string;
}

export interface PlanReviewTask {
  taskId: string;
  orderIndex: number;
  reviewType: ReviewType;
  pages: number[];
  status: PlanItemStatus;
  availableAt?: string;
  expireAt?: string;
  completedAt?: string;
  result?: number;
}

export interface GetPlanDetailsResponse {
  planId: string;
  planName: string;
  status: PlanStatus;
  createdAt: string;
  nextGenerationDate: string;
  updatedAt: string;
  memorizationSessionDays: Day[];
  pagesCountPerSession: number;
  memorizationPageNumbers: number[];
  reviewPageNumbers: number[];
  memorizationSessions: PlanMemorizationSession[];
  reviewTasks: PlanReviewTask[];
}

export interface DeletePlanResponse {
  planId: string;
  deletedSessionsCount: number;
  deletedReviewTasksCount: number;
}

