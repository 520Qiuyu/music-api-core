import type { Context, Next } from 'koa';
import { createRateLimiter } from '../../infra/ratelimit.js';
import { MusicApiError, ErrorCodes } from '../../errors/index.js';

export interface RateLimitOptions {
  /** 每 IP 每分钟请求数 */
  ip: number;
  /** 每 API Key 每分钟请求数 */
  key: number;
}

/**
 * 双层限流：按 IP + 按 API Key 令牌桶。
 */
export function ratelimit(options: RateLimitOptions) {
  const ipLimiter = createRateLimiter({ ratePerMinute: options.ip });
  const keyLimiter = createRateLimiter({ ratePerMinute: options.key });

  return async (ctx: Context, next: Next) => {
    const ip = ctx.ip || 'unknown';
    if (!ipLimiter.tryConsume(ip)) {
      throw new MusicApiError(ErrorCodes.RATE_LIMITED, 'Too many requests (ip)');
    }
    const key = ctx.get('x-api-key') || ctx.get('authorization');
    if (key && !keyLimiter.tryConsume(key)) {
      throw new MusicApiError(ErrorCodes.RATE_LIMITED, 'Too many requests (key)');
    }
    await next();
  };
}
