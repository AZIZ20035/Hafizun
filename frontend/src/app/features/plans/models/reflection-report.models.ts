export interface ReflectionReportItem {
  id: string;
  summary: string;
  bestPracticeTimeRecommendation: string;
  focusAreas: string;
  nextSessionAdvice: string;
  createdAt: string;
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
}
