import type { Context, Next } from 'koa';

/**
 * 统一响应包装：业务正常时把 body 包成 {code:0,message:'ok',data}。
 * 业务可直接 ctx.body = result，由本中间件包装；错误由 errorHandler 处理。
 */
export function responseWrapper() {
  return async (ctx: Context, next: Next) => {
    await next();
    // 仅包装尚未包装、且状态为 2xx 的 JSON 响应
    if (ctx.status >= 200 && ctx.status < 300 && ctx.body !== undefined && ctx.type.includes('json')) {
      const body = ctx.body as Record<string, unknown> | null;
      const alreadyWrapped =
        body !== null && typeof body === 'object' && 'code' in body && 'message' in body;
      if (!alreadyWrapped) {
        ctx.body = { code: 0, message: 'ok', data: ctx.body };
      }
    }
  };
}
