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
}

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  [PlanStatus.Draft]: 'مسودة',
  [PlanStatus.Active]: 'نشطة',
  [PlanStatus.Completed]: 'مكتملة',
  [PlanStatus.Cancelled]: 'ملغاة',
};
