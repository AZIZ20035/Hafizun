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
        return res.data;
      }
      return null;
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
        return res.data;
      }
      return null;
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
