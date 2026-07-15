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

export interface ApiResponse<T = any> {
  data: T;
  isSuccess: boolean;
  message: string;
  errorCode: ErrorCode;
  /** Optional legacy fields for backward compatibility */
  status?: number;
  success?: boolean;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
