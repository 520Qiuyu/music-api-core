/** 业务错误码 */
export const ErrorCodes = {
  OK: 0,
  UNKNOWN: 1000,
  UPSTREAM: 1001,
  BAD_REQUEST: 2000,
  UNAUTHORIZED: 2001,
  FORBIDDEN: 2002,
  NOT_FOUND: 3000,
  COPYRIGHT: 3001,
  RATE_LIMITED: 4000,
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

const DEFAULT_STATUS: Record<number, number> = {
  0: 200,
  1000: 500,
  1001: 502,
  2000: 400,
  2001: 401,
  2002: 403,
  3000: 404,
  3001: 403,
  4000: 429,
};

/** 统一业务异常 */
export class MusicApiError extends Error {
  readonly code: number;
  readonly status: number;
  override readonly cause?: unknown;

  constructor(code: ErrorCode | number, message: string, status?: number, cause?: unknown) {
    super(message);
    this.name = 'MusicApiError';
    this.code = code;
    this.status = status ?? DEFAULT_STATUS[code] ?? 500;
    this.cause = cause;
  }

  toJSON() {
    return { code: this.code, message: this.message };
  }
}

export function isMusicApiError(e: unknown): e is MusicApiError {
  return e instanceof MusicApiError;
}

/** 尚未实现的能力 */
export function notImplemented(feature: string): MusicApiError {
  return new MusicApiError(ErrorCodes.UNKNOWN, `Not implemented: ${feature}`, 501);
}
