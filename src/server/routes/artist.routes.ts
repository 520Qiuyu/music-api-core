import Router from '@koa/router';
import { z } from 'zod';
import type { Services } from '../../services/index.js';
import { validate, getValidatedQuery } from '../middleware/validate.js';

const pageSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(50),
});

/** /api/v1/artists */
export function artistRoutes(services: Services): Router {
  const router = new Router({ prefix: '/artists' });

  router.get('/:id', async (ctx) => {
    ctx.body = await services.artist.getArtist(ctx.params.id!);
  });

  router.get('/:id/songs', validate(pageSchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof pageSchema>>(ctx);
    ctx.body = await services.artist.getArtistSongs(ctx.params.id!, q.page, q.pageSize);
  });

  router.get('/:id/albums', validate(pageSchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof pageSchema>>(ctx);
    ctx.body = await services.artist.getArtistAlbums(ctx.params.id!, q.page, q.pageSize);
  });

  return router;
}
