import { Injectable, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '@core/http/api.service';
import { ApiResponse } from '@shared/models/api-response.model';

export interface StartRecitationSessionRequest {
  surahNumber: number;
  startAyah: number;
  endAyah: number;
}

export interface SurahRange {
  surahNumber: number;
  startAyah: number;
  endAyah: number;
}

export interface SessionWord {
  globalIndex: number;
  surahNumber: number;
  ayahNumber: number;
  wordNumber: number;
  text: string;
  normalizedText: string;
}

export interface StartRecitationSessionData {
  sessionId: string;
  startedAt: string;
  surahRanges?: SurahRange[];
  words?: SessionWord[];
}

export interface StartLiveRecitationSessionRequest {
  taskId: string;
  taskType: string;
}

export interface SurahRangeDto {
  surahNumber: number;
  surahName: string;
  startAyah: number;
  endAyah: number;
}

export interface AiCoachCommentDto {
  id: string;
  kind: 'praise' | 'improvement' | 'rule';
  title: string;
  text: string;
}

export interface WordAttentionItemDto {
  wordIndex: number;
  surahId: number;
  ayahNumber: number;
  expectedWord: string;
  spokenWord: string | null;
  reason: string;
}

export interface LiveSessionEndSummaryDto {
  sessionId: string;
  surahId: number;
  surahName: string;
  startAyah: number;
  endAyah: number;
  isMultiSurah: boolean;
  surahRanges: SurahRangeDto[];
  accuracyPercentage: number;
  durationSeconds: number;
  totalWords: number;
  correctWords: number;
  mistakeCount: number;
  isMemorizationSession?: boolean;
  planId?: string | null;
  recitationResultId?: string | null;
  reportId?: string | null;
  pages?: number[];
  aiCoachComments: AiCoachCommentDto[];
  wordsNeedingAttention: WordAttentionItemDto[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function pickValue(obj: Record<string, unknown> | null, ...keys: string[]): unknown {
  if (!obj) return undefined;
  for (const key of keys) {
    if (obj[key] != null && obj[key] !== '') return obj[key];
  }
  const lower = new Map(Object.entries(obj).map(([k, v]) => [k.toLowerCase(), v]));
  for (const key of keys) {
    const v = lower.get(key.toLowerCase());
    if (v != null && v !== '') return v;
  }
  return undefined;
}

function pickStr(obj: Record<string, unknown> | null, ...keys: string[]): string {
  const v = pickValue(obj, ...keys);
  return v == null ? '' : String(v).trim();
}

function pickNum(obj: Record<string, unknown> | null, ...keys: string[]): number {
  const v = pickValue(obj, ...keys);
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function pickBool(obj: Record<string, unknown> | null, ...keys: string[]): boolean {
  const v = pickValue(obj, ...keys);
  if (typeof v === 'boolean') return v;
  if (v === 1 || v === '1' || v === 'true') return true;
  return false;
}

function coerceList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string' && value.trim()) return [value];
  const rec = asRecord(value);
  if (!rec) return [];
  if (Array.isArray(rec['$values'])) return rec['$values'] as unknown[];
  if (Array.isArray(rec['items'])) return rec['items'] as unknown[];
  if (Array.isArray(rec['Items'])) return rec['Items'] as unknown[];
  if (pickValue(rec, 'text', 'Text', 'message', 'Message', 'title', 'Title', 'content', 'Content')) {
    return [rec];
  }
  return [];
}

function pickArray(obj: Record<string, unknown> | null, ...keys: string[]): unknown[] {
  return coerceList(pickValue(obj, ...keys));
}

function commentsFromReportObject(o: Record<string, unknown> | null): AiCoachCommentDto[] {
  if (!o) return [];
  const nested = asRecord(pickValue(o, 'aiCoachReport', 'AiCoachReport', 'coachReport', 'CoachReport', 'report', 'Report'));
  const src = nested || o;
  const summary = pickStr(
    src,
    'summary',
    'Summary',
    'overallFeedback',
    'OverallFeedback',
    'evaluation',
    'Evaluation',
    'aiSummary',
    'AiSummary',
  );
  const focus = pickStr(src, 'focusAreas', 'FocusAreas', 'improvements', 'Improvements', 'weakPoints', 'WeakPoints');
  const next = pickStr(
    src,
    'nextSessionAdvice',
    'NextSessionAdvice',
    'recommendation',
    'Recommendation',
    'advice',
    'Advice',
  );
  const out: AiCoachCommentDto[] = [];
  if (summary) {
    out.push({ id: 'report-1', kind: 'praise', title: 'تقييم الجلسة والأداء', text: summary });
  }
  if (focus) {
    out.push({ id: 'report-2', kind: 'improvement', title: 'مواضع تحتاج إلى تركيز', text: focus });
  }
  if (next) {
    out.push({ id: 'report-3', kind: 'rule', title: 'توصيات للجلسة القادمة', text: next });
  }
  return out;
}

function normalizeCoachKind(raw: unknown): AiCoachCommentDto['kind'] {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw === 0) return 'praise';
    if (raw === 1) return 'improvement';
    if (raw === 2) return 'rule';
  }
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (s === '0' || s === 'praise' || s === 'positive' || s === 'compliment' || s === 'إشادة') {
    return 'praise';
  }
  if (s === '2' || s === 'rule' || s === 'tip' || s === 'guidance' || s === 'قاعدة' || s === 'حكم') {
    return 'rule';
  }
  return 'improvement';
}

function normalizeCoachComment(raw: unknown, index: number): AiCoachCommentDto | null {
  if (typeof raw === 'string' && raw.trim()) {
    return {
      id: `coach-${index}`,
      kind: 'improvement',
      title: 'توجيه المدرب',
      text: raw.trim(),
    };
  }
  const o = asRecord(raw);
  if (!o) return null;
  const kindRaw = pickValue(o, 'kind', 'Kind', 'type', 'Type');
  const kindNested = asRecord(kindRaw);
  const title = pickStr(o, 'title', 'Title', 'heading', 'Heading', 'headline', 'Headline', 'name', 'Name');
  const text = pickStr(
    o,
    'text',
    'Text',
    'body',
    'Body',
    'message',
    'Message',
    'content',
    'Content',
    'comment',
    'Comment',
    'description',
    'Description',
    'note',
    'Note',
    'tip',
    'Tip',
  );
  if (!title && !text) return null;
  return {
    id: pickStr(o, 'id', 'Id') || `coach-${index}`,
    kind: normalizeCoachKind(kindNested ? pickValue(kindNested, 'name', 'Name', 'value', 'Value') : kindRaw),
    title: title || 'توجيه المدرب',
    text: text || title,
  };
}

function normalizeAttentionWord(raw: unknown): WordAttentionItemDto | null {
  const o = asRecord(raw);
  const expectedWord = pickStr(o, 'expectedWord', 'ExpectedWord', 'word', 'Word', 'text', 'Text');
  if (!expectedWord) return null;
  const spoken = pickStr(o, 'spokenWord', 'SpokenWord', 'spoken', 'Spoken');
  return {
    wordIndex: pickNum(o, 'wordIndex', 'WordIndex', 'index', 'Index'),
    surahId: pickNum(o, 'surahId', 'SurahId', 'surahNumber', 'SurahNumber'),
    ayahNumber: pickNum(o, 'ayahNumber', 'AyahNumber', 'ayah', 'Ayah'),
    expectedWord,
    spokenWord: spoken || null,
    reason: pickStr(o, 'reason', 'Reason', 'message', 'Message', 'note', 'Note'),
  };
}

function normalizeSurahRange(raw: unknown): SurahRangeDto | null {
  const o = asRecord(raw);
  if (!o) return null;
  const surahNumber = pickNum(o, 'surahNumber', 'SurahNumber', 'surahId', 'SurahId');
  if (!surahNumber) return null;
  return {
    surahNumber,
    surahName: pickStr(o, 'surahName', 'SurahName', 'name', 'Name'),
    startAyah: pickNum(o, 'startAyah', 'StartAyah'),
    endAyah: pickNum(o, 'endAyah', 'EndAyah'),
  };
}

/** Unwrap `{ success, data }` or PascalCase end-session payloads into a stable DTO. */
export function normalizeLiveSessionEndSummary(raw: unknown): LiveSessionEndSummaryDto | null {
  let o = asRecord(raw);
  if (!o) return null;

  const nested = pickValue(o, 'data', 'Data');
  if (asRecord(nested) && pickValue(asRecord(nested), 'sessionId', 'SessionId', 'aiCoachComments', 'AiCoachComments')) {
    o = asRecord(nested);
  }
  if (!o) return null;

  let comments = pickArray(
    o,
    'aiCoachComments',
    'AiCoachComments',
    'comments',
    'Comments',
    'coachComments',
    'CoachComments',
    'insights',
    'Insights',
    'notes',
    'Notes',
  )
    .map((item, i) => normalizeCoachComment(item, i))
    .filter((c): c is AiCoachCommentDto => !!c);

  if (comments.length === 0) {
    comments = commentsFromReportObject(o);
  }

  const words = pickArray(
    o,
    'wordsNeedingAttention',
    'WordsNeedingAttention',
    'attentionWords',
    'AttentionWords',
    'mistakes',
    'Mistakes',
  )
    .map((item) => normalizeAttentionWord(item))
    .filter((w): w is WordAttentionItemDto => !!w);

  const surahRanges = pickArray(o, 'surahRanges', 'SurahRanges')
    .map((item) => normalizeSurahRange(item))
    .filter((r): r is SurahRangeDto => !!r);

  const sessionId = pickStr(o, 'sessionId', 'SessionId');
  const accuracy = pickNum(o, 'accuracyPercentage', 'AccuracyPercentage', 'accuracy', 'Accuracy');

  return {
    sessionId,
    surahId: pickNum(o, 'surahId', 'SurahId', 'surahNumber', 'SurahNumber'),
    surahName: pickStr(o, 'surahName', 'SurahName'),
    startAyah: pickNum(o, 'startAyah', 'StartAyah'),
    endAyah: pickNum(o, 'endAyah', 'EndAyah'),
    isMultiSurah: pickBool(o, 'isMultiSurah', 'IsMultiSurah') || surahRanges.length > 1,
    surahRanges,
    accuracyPercentage: accuracy,
    durationSeconds: pickNum(o, 'durationSeconds', 'DurationSeconds'),
    totalWords: pickNum(o, 'totalWords', 'TotalWords'),
    correctWords: pickNum(o, 'correctWords', 'CorrectWords'),
    mistakeCount: pickNum(o, 'mistakeCount', 'MistakeCount'),
    isMemorizationSession: pickBool(o, 'isMemorizationSession', 'IsMemorizationSession'),
    planId: pickStr(o, 'planId', 'PlanId') || null,
    recitationResultId: pickStr(o, 'recitationResultId', 'RecitationResultId') || null,
    reportId: pickStr(o, 'reportId', 'ReportId') || null,
    pages: pickArray(o, 'pages', 'Pages').map((p) => Number(p)).filter((n) => Number.isFinite(n)),
    aiCoachComments: comments,
    wordsNeedingAttention: words,
  };
}

@Injectable({
  providedIn: 'root',
})
export class RecitationApiService {
  private readonly api = inject(ApiService);

  async startSession(body: StartRecitationSessionRequest): Promise<StartRecitationSessionData> {
    const res = await firstValueFrom(
      this.api.post<ApiResponse<StartRecitationSessionData>>('recitation/session/start', body),
    );

    const ok = res?.success ?? res?.isSuccess;
    if (!ok || !res?.data?.sessionId) {
      throw new RecitationApiError(
        res?.message || 'تعذر بدء جلسة التسميع.',
        typeof res?.errorCode === 'number' ? res.errorCode : undefined,
      );
    }

    return res.data;
  }

  async startLiveTaskSession(body: StartLiveRecitationSessionRequest): Promise<StartRecitationSessionData> {
    const res = await firstValueFrom(
      this.api.post<ApiResponse<StartRecitationSessionData>>('live-recitation/session/start', body),
    );

    const ok = res?.success ?? res?.isSuccess;
    if (!ok || !res?.data?.sessionId) {
      throw new RecitationApiError(
        res?.message || 'تعذر بدء جلسة التسميع للمهمة.',
        typeof res?.errorCode === 'number' ? res.errorCode : undefined,
      );
    }

    return res.data;
  }

  /**
   * End Tarteel / Free Recitation Session
   * DELETE /api/recitation/session/end/{sessionId}
   */
  async endSession(
    sessionId: string,
    aborted: boolean = false,
    durationSeconds?: number,
  ): Promise<LiveSessionEndSummaryDto | null> {
    if (!sessionId) return null;

    const query = `aborted=${aborted}${durationSeconds !== undefined && durationSeconds > 0 ? `&durationSeconds=${Math.round(durationSeconds)}` : ''}`;
    const url = `recitation/session/end/${sessionId}?${query}`;

    try {
      const res = await firstValueFrom(
        this.api.delete<ApiResponse<LiveSessionEndSummaryDto>>(url),
      ).catch((delErr) => {
        if (delErr instanceof HttpErrorResponse && delErr.status === 405) {
          return firstValueFrom(this.api.post<ApiResponse<LiveSessionEndSummaryDto>>(url, {}));
        }
        throw delErr;
      });

      const ok = res?.success ?? res?.isSuccess;
      if (ok && res?.data) {
        return normalizeLiveSessionEndSummary(res.data);
      }
      return normalizeLiveSessionEndSummary(res) ?? null;
    } catch (err) {
      if (err instanceof HttpErrorResponse && (err.status === 404 || err.status === 401)) {
        return null;
      }
      console.warn('[RecitationApi] endSession failed:', err);
      return null;
    }
  }

  /**
   * End Scheduled Live Task Session (Plan Memorization / Review)
   * DELETE /api/live-recitation/session/end/{sessionId}
   */
  async endLiveTaskSession(
    sessionId: string,
    aborted: boolean = false,
    durationSeconds?: number,
  ): Promise<LiveSessionEndSummaryDto | null> {
    if (!sessionId) return null;

    const query = `aborted=${aborted}${durationSeconds !== undefined && durationSeconds > 0 ? `&durationSeconds=${Math.round(durationSeconds)}` : ''}`;
    const url = `live-recitation/session/end/${sessionId}?${query}`;

    try {
      const res = await firstValueFrom(
        this.api.delete<ApiResponse<LiveSessionEndSummaryDto>>(url),
      ).catch((delErr) => {
        if (delErr instanceof HttpErrorResponse && delErr.status === 405) {
          return firstValueFrom(this.api.post<ApiResponse<LiveSessionEndSummaryDto>>(url, {}));
        }
        throw delErr;
      });

      const ok = res?.success ?? res?.isSuccess;
      if (ok && res?.data) {
        return normalizeLiveSessionEndSummary(res.data);
      }
      return normalizeLiveSessionEndSummary(res) ?? null;
    } catch (err) {
      if (err instanceof HttpErrorResponse && (err.status === 404 || err.status === 401)) {
        return null;
      }
      console.warn('[RecitationApi] endLiveTaskSession failed:', err);
      return null;
    }
  }
}

export class RecitationApiError extends Error {
  constructor(
    message: string,
    public readonly errorCode?: number | string,
    public readonly httpStatus?: number,
  ) {
    super(message);
    this.name = 'RecitationApiError';
  }

  /** User-facing downtime message — stay on screen, toast only */
  static readonly serverUnavailableMessage =
    'الخادم غير متاح حالياً. حاول مرة أخرى خلال دقائق.';

  static fromHttp(err: unknown, fallback = RecitationApiError.serverUnavailableMessage): RecitationApiError {
    if (err instanceof RecitationApiError) return err;

    if (err instanceof HttpErrorResponse) {
      if (
        err.status === 503 ||
        err.status === 0 ||
        err.status === 500 ||
        err.status >= 500
      ) {
        return new RecitationApiError(RecitationApiError.serverUnavailableMessage, err.status, err.status);
      }

      const body = err.error as ApiResponse<unknown> | string | null;
      const message =
        (typeof body === 'object' && body && 'message' in body && typeof body.message === 'string'
          ? body.message
          : null) ||
        (err.status === 401
          ? 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.'
          : fallback);

      return new RecitationApiError(message, err.status, err.status);
    }

    if (err instanceof Error && err.message) {
      const msg = err.message.toLowerCase();
      if (
        msg.includes('failed to fetch') ||
        msg.includes('network') ||
        msg.includes('negotiation') ||
        msg.includes('err_connection') ||
        msg.includes('timeout') ||
        msg.includes('hub') ||
        msg.includes('websocket')
      ) {
        return new RecitationApiError(RecitationApiError.serverUnavailableMessage);
      }
      return new RecitationApiError(fallback);
    }

    return new RecitationApiError(fallback);
  }
}
