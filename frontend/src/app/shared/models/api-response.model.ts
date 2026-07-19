export enum ErrorCode {
  None = 0,
  BadRequest = 400,
  Unauthorized = 401,
  Forbidden = 403,
  NotFound = 404,
  Timeout = 408,
  Conflict = 409,
  UnprocessableEntity = 422,
  InternalServerError = 500,
  ServiceUnavailable = 503,
}

/**
 * Unified API response wrapper.
 *
 * The backend returns `{ success, message, data, errorCode? }`.
 * `isSuccess` is kept as an alias for backward compatibility with
 * existing component code that reads `res.isSuccess`.
 */
export interface ApiResponse<T = any> {
  /** Primary success flag from the new API */
  success: boolean;
  message: string;
  data: T;
  errorCode?: ErrorCode | string;

  /**
   * @deprecated Use `success` instead. Kept for backward compat —
   * mapped automatically via the getter-style check `res.isSuccess ?? res.success`.
   */
  isSuccess?: boolean;

  /** Optional legacy fields */
  status?: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
