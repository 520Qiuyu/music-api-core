import type { Context, Next } from 'koa';

export interface CorsOptions {
  /** 允许的来源；默认 '*' */
  origin?: string | string[] | ((ctx: Context) => string | null | undefined);
  /** 允许的方法 */
  allowMethods?: string[];
  /** 允许的请求头 */
  allowHeaders?: string[];
  /** 暴露给浏览器的响应头 */
  exposeHeaders?: string[];
  /** 是否允许携带凭证（Cookie/Authorization）；与 origin='*' 互斥 */
  credentials?: boolean;
  /** 预检请求缓存时间（秒） */
  maxAge?: number;
}

const DEFAULT_OPTIONS: Required<Omit<CorsOptions, 'origin'>> & { origin: CorsOptions['origin'] } = {
  origin: '*',
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization', 'X-API-Key', 'X-Provider'],
  exposeHeaders: [],
  credentials: false,
  maxAge: 86400,
};

/**
 * CORS 中间件：处理跨域与 OPTIONS 预检。
 * - origin 支持字符串 / 字符串数组 / 函数（动态判定，如白名单反射）
 * - credentials=true 时不能用 '*'，自动反射请求 Origin
 */
export function cors(options: CorsOptions = {}) {
  const opts = { ...DEFAULT_OPTIONS, ...options };

  return async (ctx: Context, next: Next) => {
    const requestOrigin = ctx.get('Origin');

    // 计算允许的 Origin
    let allowOrigin: string | null = null;
    if (typeof opts.origin === 'function') {
      allowOrigin = opts.origin(ctx) ?? null;
    } else if (Array.isArray(opts.origin)) {
      allowOrigin = opts.origin.includes(requestOrigin) ? requestOrigin : null;
    } else {
      allowOrigin = opts.origin ?? null;
    }
    // credentials 模式下禁止 '*'，改为反射
    if (opts.credentials && allowOrigin === '*') {
      allowOrigin = requestOrigin || null;
    }

    if (allowOrigin) {
      ctx.set('Access-Control-Allow-Origin', allowOrigin);
      ctx.set('Vary', 'Origin');
    }

    // 预检请求
    if (ctx.method === 'OPTIONS') {
      ctx.set('Access-Control-Allow-Methods', opts.allowMethods.join(', '));
      if (opts.allowHeaders.length > 0) {
        ctx.set('Access-Control-Allow-Headers', opts.allowHeaders.join(', '));
      }
      if (opts.credentials) {
        ctx.set('Access-Control-Allow-Credentials', 'true');
      }
      if (opts.maxAge > 0) {
        ctx.set('Access-Control-Max-Age', String(opts.maxAge));
      }
      ctx.status = 204;
      return;
    }

    // 实际请求
    if (opts.credentials) {
      ctx.set('Access-Control-Allow-Credentials', 'true');
    }
    if (opts.exposeHeaders.length > 0) {
      ctx.set('Access-Control-Expose-Headers', opts.exposeHeaders.join(', '));
    }

    await next();
  };
}
