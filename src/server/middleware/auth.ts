import type { Context, Next } from 'koa';
import { MusicApiError, ErrorCodes } from '../../errors/index.js';

export interface AuthOptions {
  /** 允许的 API Key；为空则不校验 */
  apiKeys: string[];
  /** 放行路径（前缀） */
  whitelist?: string[];
  /** API 路由前缀（用于默认白名单拼接） */
  apiPrefix?: string;
}

/**
 * API Key 鉴权：X-API-Key 或 Authorization: Bearer。
 */
export function auth(options: AuthOptions) {
  const prefix = options.apiPrefix ?? '/api/v1';
  const whitelist = options.whitelist ?? ['/health', `${prefix}/providers`, `${prefix}/platforms`];

  return async (ctx: Context, next: Next) => {
    if (whitelist.some((p) => ctx.path.startsWith(p))) {
      await next();
      return;
    }
    if (options.apiKeys.length === 0) {
      await next();
      return;
    }

    const headerKey = ctx.get('x-api-key');
    const bearer = ctx.get('authorization').replace(/^Bearer\s+/i, '');
    const key = headerKey || bearer;

    if (!key) {
      throw new MusicApiError(ErrorCodes.UNAUTHORIZED, 'Missing API key');
    }
    if (!options.apiKeys.includes(key)) {
      throw new MusicApiError(ErrorCodes.FORBIDDEN, 'Invalid API key');
    }
    await next();
  };
}
