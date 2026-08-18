export type TaskCategory = 'memorization' | 'review';
export type TaskReviewType = 'memorization' | 'near' | 'far';

export interface TodayTask {
  id: string; // taskId or sessionId
  type: TaskCategory; // 'memorization' | 'review'
  reviewType: TaskReviewType; // 'memorization' | 'near' | 'far'
  orderIndex: number;
  title: string; // "حفظ جديد", "مراجعة قريبة", "مراجعة بعيدة"
  surahName: string;
  surahId: number;
  pages: number[];
  pagesDisplay: string;
  status: 'available' | 'locked' | 'completed' | 'expired';
  availableAt?: string | null;
  expireAt?: string | null;
  completedAt?: string | null;
  estimatedMinutes: number;
  accuracyScore?: number;
  
  // Specific identifiers
  sessionId?: string; // set if type === 'memorization'
  taskId?: string;    // set if type === 'review'
  rawItem?: any;
}

export type ReviewFilter = 'all' | 'memorization' | 'near' | 'far';
