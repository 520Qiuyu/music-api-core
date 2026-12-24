import type { Context, Next } from 'koa';
import { isMusicApiError } from '../../errors/index.js';

/**
 * 全局错误处理中间件：
 * MusicApiError → {code,message}；未知错误 → 1000。
 */
export function errorHandler() {
  return async (ctx: Context, next: Next) => {
    try {
      await next();
    } catch (err) {
      if (isMusicApiError(err)) {
        ctx.status = err.status;
        ctx.body = { code: err.code, message: err.message };
      } else {
        ctx.status = 500;
        ctx.body = { code: 1000, message: 'Internal server error' };
        ctx.app.emit('error', err, ctx);
      }
    }
  };
}
