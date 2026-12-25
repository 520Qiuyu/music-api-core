import Router from '@koa/router';
import { z } from 'zod';
import type { Services } from '../../services/index.js';
import { QUALITY_LEVELS } from '../../types/index.js';
import { validate, getValidatedBody, getValidatedQuery } from '../middleware/validate.js';

const PLATFORM = z.enum(['qq', 'qishui', 'kugou', 'netease']);

const qualitySchema = z.object({
  quality: z.enum(QUALITY_LEVELS).optional(),
  raw: z.coerce.boolean().optional(),
  platform: PLATFORM.optional(),
  type: z.enum(['song', 'mv', 'video']).default('song'),
});

const batchUrlSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
  quality: z.enum(QUALITY_LEVELS).optional(),
  platform: PLATFORM.optional(),
  type: z.enum(['song', 'mv', 'video']).default('song'),
});

/** /api/v1/songs */
export function songRoutes(services: Services): Router {
  const router = new Router({ prefix: '/songs' });

  router.get('/:id', validate(qualitySchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof qualitySchema>>(ctx);
    ctx.body = await services.song.getSong(ctx.params.id!, q.platform, q.type);
  });

  router.get('/:id/qualities', validate(qualitySchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof qualitySchema>>(ctx);
    ctx.body = await services.song.getSongQualities(ctx.params.id!, q.platform);
  });

  router.get('/:id/url', validate(qualitySchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof qualitySchema>>(ctx);
    ctx.body = await services.song.getSongUrl(ctx.params.id!, q.quality, q.platform, q.type);
  });

  router.post('/urls', validate(batchUrlSchema, 'body'), async (ctx) => {
    const body = getValidatedBody<z.infer<typeof batchUrlSchema>>(ctx);
    ctx.body = await services.song.getSongUrls(body.ids, body.quality, body.platform, body.type);
  });

  router.get('/:id/lyric', validate(qualitySchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof qualitySchema>>(ctx);
    ctx.body = await services.song.getLyric(ctx.params.id!, q.platform);
  });

  return router;
}
