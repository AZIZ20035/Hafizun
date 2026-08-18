import { PlanMemorizationSession, PlanItemStatus, PlanStatus } from '../models/plan.models';

/**
 * Result structure returned by session gating checks
 */
export interface SessionGatingResult {
  canStart: boolean;
  reason?: 'plan_closed' | 'not_available_status' | 'early_first_attempt' | 'outside_retry_window' | 'expired';
  message?: string;
  formattedDateLabel?: string;
  isFirstAttempt?: boolean;
  isRetryWindow?: boolean;
  availableDateLabel?: string;
  expireDateLabel?: string;
}

/**
 * Information regarding absence balance and consecutive absence warnings
 */
export interface AbsenceBalanceInfo {
  hasAbsence: boolean;
  absenceCount: number;
  remainingBeforeClosure: number;
  isClosed: boolean;
  warningMessage: string | null;
}

/**
 * Converts a date or date string to Egypt (Africa/Cairo) local date string in YYYY-MM-DD format.
 */
export function toEgyptDateString(dateInput: string | Date | null | undefined): string | null {
  if (!dateInput) return null;
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return null;
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    return formatter.format(d); // "YYYY-MM-DD"
  } catch (err) {
    console.error('Error formatting Egypt date string:', err);
    return null;
  }
}

/**
 * Gets Egypt date components (year, month, day, dateString).
 */
export function getEgyptDate(date: Date = new Date()): { year: number; month: number; day: number; dateString: string } {
  const dateString = toEgyptDateString(date) || new Date().toISOString().split('T')[0];
  const [year, month, day] = dateString.split('-').map(Number);
  return { year, month, day, dateString };
}

/**
 * Formats a date in Arabic format with day name and Egypt timezone.
 */
export function formatEgyptDateArabic(dateInput: string | Date | null | undefined): string | null {
  if (!dateInput) return null;
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      timeZone: 'Africa/Cairo',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).format(d);
  } catch {
    return new Intl.DateTimeFormat('ar-SA', {
      timeZone: 'Africa/Cairo',
      day: 'numeric',
      month: 'long'
    }).format(d);
  }
}

/**
 * Formats a short Arabic date for badges and tags (e.g. "الجمعة ١٥ أغسطس").
 */
export function formatEgyptShortDate(dateInput: string | Date | null | undefined): string | null {
  if (!dateInput) return null;
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      timeZone: 'Africa/Cairo',
      weekday: 'short',
      month: 'long',
      day: 'numeric'
    }).format(d);
  } catch {
    return new Intl.DateTimeFormat('ar-SA', {
      timeZone: 'Africa/Cairo',
      day: 'numeric',
      month: 'long'
    }).format(d);
  }
}

/**
 * Calculates absence status and warnings based on consecutiveAbsenceBalance and plan status.
 * consecutiveAbsenceBalance is a negative integer (e.g., -1, -2, -3).
 * Threshold for auto-closure is 3 consecutive absences (-3).
 */
export function getAbsenceBalanceInfo(balance: number | undefined, planStatus?: PlanStatus | number): AbsenceBalanceInfo {
  const isClosed = planStatus === PlanStatus.Closed || 
                   planStatus === 4 || 
                   (planStatus as any) === 'Closed' || 
                   (balance !== undefined && balance <= -3);
                   
  const count = balance !== undefined && balance < 0 ? Math.abs(balance) : 0;
  const remaining = Math.max(0, 3 - count);
  const hasAbsence = count > 0 && !isClosed;

  let warningMessage: string | null = null;
  if (hasAbsence) {
    if (remaining === 1) {
      warningMessage = 'تنبيه عاجل: لديك غياب متكرر سابق (جلستان متتاليتان). غياب جلسة واحدة إضافية سيؤدي لإغلاق الخطة تلقائياً.';
    } else {
      const remainingLabel = remaining === 2 ? 'جلستان' : `${remaining} جلسات`;
      warningMessage = `تنبيه رصيد الغياب: تم تسجيل غياب سابق (جلسة واحدة). يتبقى ${remainingLabel} قبل إغلاق الخطة تلقائياً.`;
    }
  }

  return {
    hasAbsence,
    absenceCount: count,
    remainingBeforeClosure: remaining,
    isClosed,
    warningMessage
  };
}

/**
 * Validates whether a memorization session can be started based on backend scheduling rules:
 * 1. If PlanStatus == Closed (or 4): Blocked.
 * 2. If Session is not Available (Completed or Locked): Blocked.
 * 3. If Available and isFirstAttemptWindow == true: Blocked until Egypt current calendar day matches ExpireAt.
 * 4. If Available and isFirstAttemptWindow == false (Retry/Recovery): Allowed anytime within [AvailableAt, ExpireAt] in Egypt timezone.
 */
export function checkSessionGating(
  session: PlanMemorizationSession | null | undefined,
  planStatus: PlanStatus | number | undefined,
  now: Date = new Date()
): SessionGatingResult {
  // 1. Check Plan Status
  const isPlanClosed = planStatus === PlanStatus.Closed || 
                       planStatus === 4 || 
                       (planStatus as any) === 'Closed';
  if (isPlanClosed) {
    return {
      canStart: false,
      reason: 'plan_closed',
      message: 'الخطة مغلقة بسبب تكرار الغياب، ولا يمكن بدء جلسات تسميع جديدة بها.'
    };
  }

  // 2. Check Session Existence & Status
  if (!session) {
    return {
      canStart: false,
      reason: 'not_available_status',
      message: 'الجلسة غير متوفرة.'
    };
  }

  const isCompleted = session.status === PlanItemStatus.Completed || 
                      (session.status as any) === 'Completed' || 
                      (session.status as any) === 2 || 
                      !!session.completedAt;
  if (isCompleted) {
    return {
      canStart: false,
      reason: 'not_available_status',
      message: 'هذه الجلسة مكتملة بالفعل.'
    };
  }

  const isAvailable = session.status === PlanItemStatus.Available || 
                      (session.status as any) === 'Available' || 
                      (session.status as any) === 1;
  if (!isAvailable) {
    return {
      canStart: false,
      reason: 'not_available_status',
      message: 'هذه الجلسة مغلقة حالياً وستفتح عند إكمال الجلسات السابقة وموعدها.'
    };
  }

  // 3. Time Window Validation in Egypt Timezone
  const todayEgyptStr = toEgyptDateString(now);
  const expireEgyptStr = session.expireAt ? toEgyptDateString(session.expireAt) : null;
  const availableEgyptStr = session.availableAt ? toEgyptDateString(session.availableAt) : null;
  const isFirstAttempt = session.isFirstAttemptWindow !== false;
  const expireDateLabel = session.expireAt ? (formatEgyptShortDate(session.expireAt) || expireEgyptStr || undefined) : undefined;
  const availableDateLabel = session.availableAt ? (formatEgyptShortDate(session.availableAt) || availableEgyptStr || undefined) : undefined;

  if (session.expireAt && todayEgyptStr && expireEgyptStr) {
    if (isFirstAttempt) {
      // First attempt: Session is designated for the specific day in expireAt
      if (todayEgyptStr < expireEgyptStr) {
        return {
          canStart: false,
          reason: 'early_first_attempt',
          message: `يُتاح التسميع لهذه الجلسة في يوم موعدها المحدد (${expireDateLabel}).`,
          formattedDateLabel: expireDateLabel,
          isFirstAttempt: true,
          isRetryWindow: false,
          expireDateLabel
        };
      }
      if (todayEgyptStr > expireEgyptStr) {
        return {
          canStart: false,
          reason: 'expired',
          message: 'انتهى موعد هذه الجلسة وبانتظار إعادة الجدولة التلقائية.',
          isFirstAttempt: true,
          isRetryWindow: false,
          expireDateLabel
        };
      }
      // Today is the scheduled day!
      return {
        canStart: true,
        isFirstAttempt: true,
        isRetryWindow: false,
        expireDateLabel
      };
    } else {
      // Retry / Recovery window: Can start anytime between availableAt and expireAt
      if (availableEgyptStr && todayEgyptStr < availableEgyptStr) {
        return {
          canStart: false,
          reason: 'outside_retry_window',
          message: `تبدأ فرصة إعادة التسميع لهذه الجلسة في (${availableDateLabel}).`,
          formattedDateLabel: availableDateLabel,
          isFirstAttempt: false,
          isRetryWindow: true,
          availableDateLabel,
          expireDateLabel
        };
      }
      if (todayEgyptStr > expireEgyptStr) {
        return {
          canStart: false,
          reason: 'expired',
          message: 'انتهت نافذة فرصة الإعادة لهذه الجلسة.',
          isFirstAttempt: false,
          isRetryWindow: true,
          expireDateLabel
        };
      }
      return {
        canStart: true,
        isFirstAttempt: false,
        isRetryWindow: true,
        availableDateLabel,
        expireDateLabel
      };
    }
  }

  // Fallback: If no expireAt is provided, default to allowed for available session
  return {
    canStart: true,
    isFirstAttempt,
    isRetryWindow: !isFirstAttempt,
    availableDateLabel,
    expireDateLabel
  };
}
