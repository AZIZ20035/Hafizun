export interface WordRange {
  fromWordIndex: number;
  toWordIndex: number;
}

export interface MutashabihatSource {
  surahNumber: number;
  ayahNumber: number;
  fromWordIndex: number;
  toWordIndex: number;
  sourcePhraseTextArabic: string;
}

export interface PhraseStatistics {
  surahCount: number;
  ayahCount: number;
  totalOccurrenceCount: number;
}

export interface SimilarOccurrence {
  surahNumber: number;
  surahNameArabic: string;
  ayahNumber: number;
  ayahTextArabic: string;
  ranges: WordRange[];
}

export interface PhraseMutashabihat {
  phraseId: number;
  phraseTextArabic: string;
  statistics: PhraseStatistics;
  source: MutashabihatSource;
  occurrencesInRequestedAyah: WordRange[];
  similarOccurrences: SimilarOccurrence[];
}

export interface AyahMutashabihat {
  surahNumber: number;
  surahNameArabic: string;
  ayahNumber: number;
  ayahTextArabic: string;
  phrases: PhraseMutashabihat[];
}

export interface GetPageMutashabihatResponse {
  pageNumber: number;
  ayahs: AyahMutashabihat[];
}

/** Page state for lazy loading within the session view */
export type MutashabihatLoadState = 'idle' | 'loading' | 'loaded' | 'empty' | 'error';

export interface PageMutashabihatState {
  pageNumber: number;
  state: MutashabihatLoadState;
  data: GetPageMutashabihatResponse | null;
  error: string | null;
  surahNames: string;
  isExpanded: boolean;
}
