import Router from '@koa/router';
import { z } from 'zod';
import type { Services } from '../../services/index.js';
import { validate, getValidatedBody, getValidatedQuery } from '../middleware/validate.js';

const qualitySchema = z.object({
  quality: z.enum(['low', 'standard', 'high', 'lossless', 'hires', 'dolby', 'master']).optional(),
  raw: z.coerce.boolean().optional(),
});

const batchUrlSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
  quality: z.enum(['low', 'standard', 'high', 'lossless', 'hires', 'dolby', 'master']).optional(),
});

/** /api/v1/songs */
export function songRoutes(services: Services): Router {
  const router = new Router({ prefix: '/songs' });

  router.get('/:id', validate(qualitySchema), async (ctx) => {
    ctx.body = await services.song.getSong(ctx.params.id!);
  });

  router.get('/:id/qualities', async (ctx) => {
    ctx.body = await services.song.getSongQualities(ctx.params.id!);
  });

  router.get('/:id/url', validate(qualitySchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof qualitySchema>>(ctx);
    ctx.body = await services.song.getSongUrl(ctx.params.id!, q.quality);
  });

  router.post('/urls', validate(batchUrlSchema, 'body'), async (ctx) => {
    const body = getValidatedBody<z.infer<typeof batchUrlSchema>>(ctx);
    ctx.body = await services.song.getSongUrls(body.ids, body.quality);
  });

  router.get('/:id/lyric', async (ctx) => {
    ctx.body = await services.song.getLyric(ctx.params.id!);
  });

  return router;
}
