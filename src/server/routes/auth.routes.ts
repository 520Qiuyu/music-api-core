import Router from '@koa/router';
import { z } from 'zod';
import type { Services } from '../../services/index.js';
import { validate, getValidatedBody, getValidatedQuery } from '../middleware/validate.js';

const PLATFORM = z.enum(['qq', 'qishui', 'kugou', 'netease']);

const platformQuery = z.object({ platform: PLATFORM.optional() });

const loginCookieSchema = z.object({
  cookie: z.string().min(1),
  platform: PLATFORM.optional(),
});

/**
 * /api/v1/auth —— 平台相关认证
 * 当前仅支持二维码登录与 Cookie 注入；所有端点支持 platform 参数选择平台。
 */
export function authRoutes(services: Services): Router {
  const router = new Router({ prefix: '/auth' });

  /** 列出所有平台的鉴权方式 */
  router.get('/methods', async (ctx) => {
    ctx.body = services.auth.listPlatformAuthMethods();
  });

  /** 指定平台的鉴权状态 */
  router.get('/state', validate(platformQuery), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof platformQuery>>(ctx);
    ctx.body = await services.auth.authState(q.platform);
  });

  /** Cookie 注入 */
  router.post('/login/cookie', validate(loginCookieSchema, 'body'), async (ctx) => {
    const body = getValidatedBody<z.infer<typeof loginCookieSchema>>(ctx);
    ctx.body = await services.auth.loginByCookie(body.cookie, { platform: body.platform });
  });

  /** 二维码登录：获取二维码 */
  router.post('/login/qrcode', validate(platformQuery, 'body'), async (ctx) => {
    const body = getValidatedBody<z.infer<typeof platformQuery>>(ctx);
    ctx.body = await services.auth.qrcodeStart(body.platform);
  });

  /** 二维码登录：轮询状态 */
  router.get('/login/qrcode/:unikey', validate(platformQuery), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof platformQuery>>(ctx);
    ctx.body = await services.auth.qrcodePoll(ctx.params.unikey!, q.platform);
  });

  /** 登出 */
  router.post('/logout', validate(platformQuery, 'body'), async (ctx) => {
    const body = getValidatedBody<z.infer<typeof platformQuery>>(ctx);
    await services.auth.logout(body.platform);
    ctx.body = null;
  });

  /** 当前用户 */
  router.get('/profile', validate(platformQuery), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof platformQuery>>(ctx);
    ctx.body = await services.auth.profile(q.platform);
  });

  return router;
}
