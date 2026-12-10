export type PlanGoal = 'complete-quran' | 'juz-amma' | 'review-only' | 'custom';

/** Shared Arabic labels for plan goals (cards, preview, success). */
export const PLAN_GOAL_LABELS: Record<PlanGoal, string> = {
  'complete-quran': 'ختم القرآن',
  'juz-amma': 'جزء عمّ',
  'review-only': 'مراجعة فقط',
  custom: 'ورد مخصص',
};

export type SessionPace = 1 | 2 | 3 | 'custom';

export type QuranSelectionType = 'surah' | 'juz' | 'page-range';

export interface QuranSelectionItem {
  id: string;
  type: QuranSelectionType;
  name: string;
  subtitle: string;

  // Needed only for page ranges:
  fromPage?: number;
  toPage?: number;

  // Preserve existing optional fields:
  number?: number;
}

// Keep MemorizedItem as an alias for backwards compatibility
export type MemorizedItem = QuranSelectionItem;

export interface PlanWizardDraft {
  planName: string;
  goal: PlanGoal | null;
  practiceDays: string[]; // e.g. ['Saturday', 'Sunday', ...]
  pagesPerSession: number | null;
  customPagesValue?: number | null; // helper to store the custom number of pages input if selected
  previousMemorization: QuranSelectionItem[];
  customGoalSelections: QuranSelectionItem[];
}

export interface QuranSurah {
  number: number;
  name: string;
  englishName: string;
  numberOfAyahs: number;
}

export interface SurahMetadata {
  id: number;
  name: string;
  nameSimple: string;
  nameArabic: string;
  revelationOrder: number;
  revelationPlace: string;
  versesCount: number;
  bismillahPre: number;
  startPage: number;
  endPage: number;
  pageCount: number;
}

export interface JuzMetadata {
  juzNumber: number;
  versesCount: number;
  firstVerseKey: string;
  lastVerseKey: string;
  verseMapping: string;
  startPage: number;
  endPage: number;
  pageCount: number;
  juzNameEn: string;
  juzNameAr: string;
}

export interface QuranMetadataResponse {
  juzs: JuzMetadata[];
  surahs: SurahMetadata[];
}

export interface CreatePlanRequest {
  planName: string;
  memorizationSessionDays: number[];
  pagesCountPerSession: number;
  memorizationSurahIds: number[];
  memorizationJuzNumbers: number[];
  memorizationPageRanges: { fromPage: number; toPage: number }[];
  reviewSurahIds: number[];
  reviewJuzNumbers: number[];
  reviewPageRanges: { fromPage: number; toPage: number }[];
}

export interface CreatePlanResponse {
  planId: string;
  sessionCount: number;
  reviewTaskCount: number;
}

