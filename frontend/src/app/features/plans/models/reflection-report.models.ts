export interface ReflectionReportItem {
  id: string;
  summary: string;
  bestPracticeTimeRecommendation: string;
  focusAreas: string;
  nextSessionAdvice: string;
  createdAt: string;
}

export interface WeeklyReportItem {
  id: string;
  summary: string;
  bestPracticeTimeRecommendation: string;
  strengths: string;
  focusAreas: string;
  nextWeekAdvice: string;
  createdAt: string;
  expireAt?: string;
}

export interface AccuracyPoint {
  date: string;
  accuracy: number;
}

export interface ReflectionReportData {
  currentReport: ReflectionReportItem;
  previousReport: ReflectionReportItem | null;
  sessionAccuracies: AccuracyPoint[];
  revisionAccuracies: AccuracyPoint[];
  weeklyReport?: WeeklyReportItem | null;
}

