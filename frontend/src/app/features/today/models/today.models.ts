export interface ReviewPage {
  surahName: string;
  pageNumbers: number[];
}

export interface ReviewTask {
  taskId: string;
  orderIndex: number;
  reviewType: number; // 0 = NearReview, 1 = FarReview
  pages: ReviewPage[];
  status: number; // 0 = Pending, 1 = Completed
  availableAt: string;
  expireAt: string;
  completedAt: string | null;
  result: {
    accuracyScore: number;
    completionTimeSeconds?: number;
  } | null;

  // UI properties added during orchestration
  computedStatus: 'completed' | 'available' | 'locked' | 'expired';
  surahId: number;
  estimatedMinutes: number;
}
