import Koa from 'koa';
import helmetModule from 'koa-helmet';
import bodyParser from 'koa-bodyparser';
import compress from 'koa-compress';
import type { Services } from '../services/index.js';
import type { Config } from '../config/index.js';
import { errorHandler } from './middleware/error.js';
import { responseWrapper } from './middleware/response.js';
import { auth } from './middleware/auth.js';
import { cors } from './middleware/cors.js';
import { ratelimit } from './middleware/ratelimit.js';
import { apiRoutes } from './routes/index.js';
import { staticPages } from './static-pages.js';

export interface CreateAppOptions {
  services: Services;
  config: Config;
}

/** 创建 Koa2 应用 */
export function createApp({ services, config }: CreateAppOptions): Koa {
  const app = new Koa();

  app.use(errorHandler());
  // cors
  app.use(cors());
  // koa-helmet 的导出形式随版本不同（default / named），做一次归一
  const helmet = ((helmetModule as unknown as { default?: unknown }).default ?? helmetModule) as
    (options?: unknown) => Koa.Middleware;
  app.use(helmet({
    // 搜索示例会直接展示上游 https 封面与头像；其它 CSP 指令保持 helmet 默认值。
    contentSecurityPolicy: { directives: { imgSrc: ["'self'", 'data:', 'https:'] } },
  }));
  app.use(compress());
  app.use(bodyParser());
  // 文档首页、接口文档、登录页及其静态资源统一由 Koa 托管，不经过 API Key 鉴权。
  app.use(staticPages());

  app.use(ratelimit({ ip: config.rateLimit.ip, key: config.rateLimit.key }));
  app.use(auth({ apiKeys: config.apiKeys, apiPrefix: config.apiPrefix }));

  app.use(responseWrapper());

  // 健康检查（不鉴权）
  app.use(async (ctx, next) => {
    if (ctx.path === '/health') {
      ctx.body = { status: 'ok' };
      return;
    }
    await next();
  });

  const routes = apiRoutes(services, config.apiPrefix);
  app.use(routes.routes()).use(routes.allowedMethods());

  return app;
}
