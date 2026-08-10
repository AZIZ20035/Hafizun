export interface SessionSummaryViewModel {
  surahName: string;
  surahId: number;
  startAyah: number;
  endAyah: number;
  accuracyPercentage: number;
  durationSeconds: number;
  correctWordsCount: number;
  totalWordsCount: number;
  ayahsCount: number;
  modeLabel?: string;
  dateFormatted?: string;
}

export interface AiCoachComment {
  id: string;
  kind: 'praise' | 'improvement' | 'rule';
  title: string;
  text: string;
  badge?: string;
}

export interface WordAttentionItem {
  wordIndex: number;
  surahId: number;
  ayahNumber: number;
  expectedWord: string;
  spokenWord?: string;
  reason: string;
  phoneticTip?: string;
}
