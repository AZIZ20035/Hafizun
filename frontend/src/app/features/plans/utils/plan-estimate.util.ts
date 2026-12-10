import { PlanGoal, QuranSelectionItem } from '../models/plan-wizard.models';

export interface PlanEstimateInput {
  goal: PlanGoal | null;
  practiceDaysCount: number;
  pagesPerSession: number | null;
  customPagesValue?: number | null;
  customGoalSelections: QuranSelectionItem[];
  juzList: QuranSelectionItem[];
  surahList: QuranSelectionItem[];
}

export interface PlanEstimate {
  totalTargetPages: number;
  pagesPerSession: number;
  totalSessions: number;
  estimatedWeeks: number;
  estimatedMonths: number;
  summaryLine: string;
  durationText: string;
}

export function resolvePagesPerSession(
  pagesPerSession: number | null,
  customPagesValue?: number | null
): number | null {
  if (pagesPerSession === null) return null;
  if (pagesPerSession === 0) {
    const custom = customPagesValue ?? null;
    if (custom === null || custom <= 0 || custom > 20) return null;
    return custom;
  }
  if (pagesPerSession <= 0 || pagesPerSession > 20) return null;
  return pagesPerSession;
}

export function resolveTotalTargetPages(
  goal: PlanGoal | null,
  customSelections: QuranSelectionItem[],
  juzList: QuranSelectionItem[],
  surahList: QuranSelectionItem[]
): number | null {
  if (!goal || goal === 'review-only') return null;

  if (goal === 'complete-quran') return 604;

  if (goal === 'juz-amma') {
    const juz30 = juzList.find((j) => j.number === 30);
    if (juz30?.fromPage && juz30?.toPage) {
      return juz30.toPage - juz30.fromPage + 1;
    }
    return 23;
  }

  if (goal === 'custom') {
    if (!customSelections?.length) return null;

    const uniquePages = new Set<number>();

    for (const item of customSelections) {
      if (item.type === 'page-range' && item.fromPage && item.toPage) {
        for (let p = item.fromPage; p <= item.toPage; p++) uniquePages.add(p);
        continue;
      }

      if (item.type === 'surah') {
        const surah = surahList.find((s) => s.number === item.number || s.id === item.id);
        const from = item.fromPage || surah?.fromPage;
        const to = item.toPage || surah?.toPage;
        if (!from || !to) return null;
        for (let p = from; p <= to; p++) uniquePages.add(p);
        continue;
      }

      if (item.type === 'juz') {
        const juz = juzList.find((j) => j.number === item.number || j.id === item.id);
        const from = item.fromPage || juz?.fromPage;
        const to = item.toPage || juz?.toPage;
        if (!from || !to) return null;
        for (let p = from; p <= to; p++) uniquePages.add(p);
      }
    }

    return uniquePages.size > 0 ? uniquePages.size : null;
  }

  return null;
}

export function computePlanEstimate(input: PlanEstimateInput): PlanEstimate | null {
  const { goal, practiceDaysCount } = input;
  if (!goal || goal === 'review-only' || practiceDaysCount <= 0) return null;

  const pages = resolvePagesPerSession(input.pagesPerSession, input.customPagesValue);
  if (pages === null) return null;

  const totalTargetPages = resolveTotalTargetPages(
    goal,
    input.customGoalSelections,
    input.juzList,
    input.surahList
  );
  if (totalTargetPages === null || totalTargetPages <= 0) return null;

  const totalSessions = Math.ceil(totalTargetPages / pages);
  const estimatedWeeks = Math.ceil(totalSessions / practiceDaysCount);
  const estimatedMonths = Math.max(1, Math.round(estimatedWeeks / 4.345));

  return {
    totalTargetPages,
    pagesPerSession: pages,
    totalSessions,
    estimatedWeeks,
    estimatedMonths,
    summaryLine: buildSummaryLine(practiceDaysCount, pages),
    durationText: formatDuration(estimatedWeeks, estimatedMonths),
  };
}

function buildSummaryLine(daysCount: number, pages: number): string {
  const daysPart =
    daysCount === 1 ? 'يوم واحد/أسبوع' : daysCount === 2 ? 'يومان/أسبوع' : `${toArabicDigits(daysCount)} أيام/أسبوع`;

  const pagesPart =
    pages === 1 ? 'وجه واحد' : pages === 2 ? 'وجهان' : `${toArabicDigits(pages)} أوجه`;

  return `${daysPart} · ${pagesPart}`;
}

function formatDuration(weeks: number, months: number): string {
  if (weeks <= 8) {
    return `~${formatArabicWeeks(weeks)}`;
  }
  if (months === 1) return '~شهر واحد';
  if (months === 2) return '~شهرين';
  if (months <= 10) return `~${toArabicDigits(months)} أشهر`;
  return `~${toArabicDigits(months)} شهراً`;
}

export function formatArabicWeeks(count: number): string {
  if (count === 1) return 'أسبوع واحد';
  if (count === 2) return 'أسبوعين';
  if (count >= 3 && count <= 10) return `${toArabicDigits(count)} أسابيع`;
  return `${toArabicDigits(count)} أسبوعاً`;
}

export function toArabicDigits(value: number): string {
  return String(value).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

export function formatPagesLabel(pages: number | null, customPagesValue?: number | null): string {
  const resolved = resolvePagesPerSession(pages, customPagesValue);
  if (resolved === null) return '';
  if (resolved === 1) return 'وجه واحد';
  if (resolved === 2) return 'وجهان';
  return `${toArabicDigits(resolved)} أوجه`;
}

export function formatDaysPerWeekLabel(count: number): string {
  if (count <= 0) return '';
  if (count === 1) return 'يوم واحد/أسبوع';
  if (count === 2) return 'يومان/أسبوع';
  return `${toArabicDigits(count)} أيام/أسبوع`;
}
