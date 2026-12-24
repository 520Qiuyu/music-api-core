import type { Context, Next } from 'koa';
import type { ZodSchema } from 'zod';
import { MusicApiError, ErrorCodes } from '../../errors/index.js';

/** 扩展 Context：携带校验后的数据 */
export interface ValidatedContext<TQuery = unknown, TBody = unknown> extends Context {
  validatedQuery?: TQuery;
  validatedBody?: TBody;
}

/**
 * zod 参数校验中间件：校验 ctx.query / ctx.request.body，
 * 校验结果挂到 ctx.validatedQuery / ctx.validatedBody。
 */
export function validate(schema: ZodSchema, source: 'query' | 'body' = 'query') {
  return async (ctx: Context, next: Next) => {
    const data = source === 'query' ? ctx.query : ctx.request.body;
    const result = schema.safeParse(data);
    if (!result.success) {
      const first = result.error.issues[0];
      throw new MusicApiError(
        ErrorCodes.BAD_REQUEST,
        `Invalid ${source}: ${first?.path.join('.')} ${first?.message}`,
      );
    }
    const vctx = ctx as ValidatedContext;
    if (source === 'query') {
      vctx.validatedQuery = result.data;
    } else {
      vctx.validatedBody = result.data;
    }
    await next();
  };
}

/** 读取校验后的 query */
export function getValidatedQuery<T>(ctx: Context): T {
  return (ctx as ValidatedContext<T>).validatedQuery as T;
}

/** 读取校验后的 body */
export function getValidatedBody<T>(ctx: Context): T {
  return (ctx as ValidatedContext<unknown, T>).validatedBody as T;
}
