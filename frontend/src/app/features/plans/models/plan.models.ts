export enum PlanStatus {
  Draft = 0,
  Active = 1,
  Completed = 2,
  Cancelled = 3,
  Closed = 4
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
  [PlanStatus.Closed]: 'مغلقة',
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

export interface RecitationWordResultDto {
  id?: string;
  globalIndex: number;
  pageNumber: number;
  surahNumber: number;
  surahName?: string;
  ayahNumber: number;
  wordNumber: number;
  expectedWord: string;
  spokenWord: string;
  status: number; // 0: Hidden, 1: Correct, 2: Wrong, 3: Missing, 4: Extra
  reason?: string;
}

export interface SessionReportDto {
  id?: string;
  planId?: string;
  recitationResultId?: string;
  summary: string;
  bestPracticeTimeRecommendation?: string | null;
  focusAreas?: string | null;
  nextSessionAdvice?: string | null;
  createdAt?: string;
}

export interface RecitationResultDto {
  id?: string;
  reportId?: string;
  accuracyPercentage: number;
  totalWords: number;
  correctWords: number;
  mistakeCount: number;
  durationTicks?: number;
  durationSeconds?: number;
  startedAt?: string;
  completedAt?: string;
  wordResults?: RecitationWordResultDto[];
  report?: SessionReportDto | null;
}

export interface TaskRecitationResultData {
  taskId: string;
  taskType?: 'NewMemorization' | 'NearReview' | 'FarReview' | string;
  planId: string;
  planTitle?: string;
  pages: number[];
  taskStatus: number;
  taskCompletedAt?: string;
  recitationResult?: RecitationResultDto;
  wordResults: RecitationWordResultDto[];
  report?: SessionReportDto | null;
}

export interface PlanMemorizationSession {
  sessionId: string;
  orderIndex: number;
  pages: number[];
  status: PlanItemStatus;
  availableAt?: string | null;
  expireAt?: string | null;
  isFirstAttemptWindow?: boolean;
  completedAt?: string | null;
  result?: number;
  accuracyPercentage?: number;
  recitationResult?: RecitationResultDto | null;
  report?: SessionReportDto | null;
}

export interface PlanReviewTaskPage {
  surahName: string;
  pageNumbers: number[];
}

export interface PlanReviewTask {
  taskId: string;
  orderIndex: number;
  reviewType: ReviewType;
  pages: any[];
  status: PlanItemStatus;
  availableAt?: string | null;
  expireAt?: string | null;
  completedAt?: string | null;
  result?: number | null;
  accuracyPercentage?: number | null;
  recitationResult?: RecitationResultDto | null;
  report?: SessionReportDto | null;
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
  consecutiveAbsenceBalance?: number;
  memorizationSessions: PlanMemorizationSession[];
  reviewTasks: PlanReviewTask[];
}

export interface DeletePlanResponse {
  planId: string;
  deletedSessionsCount: number;
  deletedReviewTasksCount: number;
}

export interface MistakeOccurrence {
  recitationResultId: string;
  sourceType: string;
  sourceTypeArabic: string;
  sourceSessionId?: string | null;
  sourceReviewTaskId?: string | null;
  planId?: string | null;
  isCurrentPlan?: boolean;
  occurredAt: string;
  spokenWord?: string | null;
  status: number;
}

export interface ReviewTaskWordError {
  globalIndex: number;
  wordNumber: number;
  expectedWord: string;
  occurrences: MistakeOccurrence[];
}

export interface ReviewTaskAyahErrors {
  surahNumber: number;
  surahNameArabic: string;
  ayahNumber: number;
  words: ReviewTaskWordError[];
}

export interface ReviewTaskPageErrors {
  pageNumber: number;
  hasErrors: boolean;
  emptyMessage: string;
  ayahs: ReviewTaskAyahErrors[];
}

export interface GetReviewTaskMistakesResponse {
  currentPlanId?: string;
  totalMistakes: number;
  pages: ReviewTaskPageErrors[];
}

export interface SessionHistoryDto {
  id?: string;
  taskId?: string;
  sessionId?: string;
  planTaskId?: string;
  completedAt: string;
  surahAyahs: string;
  accuracyPercentage: number;
  durationTicks: number;
  durationSeconds: number;
  type: string;
}

export interface PaginatedSessionsResponse {
  items: SessionHistoryDto[];
  pageNumber: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}
