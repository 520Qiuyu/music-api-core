import Router from '@koa/router';
import { z } from 'zod';
import type { Services } from '../../services/index.js';
import { validate, getValidatedQuery } from '../middleware/validate.js';

const pageSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(200).default(50),
});

/** /api/v1/albums */
export function albumRoutes(services: Services): Router {
  const router = new Router({ prefix: '/albums' });

  router.get('/:id', async (ctx) => {
    ctx.body = await services.album.getAlbum(ctx.params.id!);
  });

  router.get('/:id/songs', validate(pageSchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof pageSchema>>(ctx);
    ctx.body = await services.album.getAlbumSongs(ctx.params.id!, q.page, q.pageSize);
  });

  return router;
}
