import Router from '@koa/router';
import { z } from 'zod';
import type { Services } from '../../services/index.js';
import { validate, getValidatedQuery } from '../middleware/validate.js';

const PLATFORM = z.enum(['qq', 'qishui', 'kugou', 'netease']);

const searchQuerySchema = z.object({
  keyword: z.string().min(1),
  type: z.enum(['song', 'playlist', 'artist', 'album']).default('song'),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(30),
  platform: PLATFORM.optional(),
  cursor: z.string().max(512).optional(),
  searchId: z.string().trim().min(1).max(128).optional(),
});

/** /api/v1/search */
export function searchRoutes(services: Services): Router {
  const router = new Router({ prefix: '/search' });

  router.get('/', validate(searchQuerySchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof searchQuerySchema>>(ctx);
    ctx.body = await services.search.search(q);
  });

  const typedRoutes = [
    ['songs', 'song'],
    ['playlists', 'playlist'],
    ['artists', 'artist'],
    ['albums', 'album'],
  ] as const;
  for (const [path, type] of typedRoutes) {
    router.get(`/${path}`, validate(searchQuerySchema), async (ctx) => {
      const q = getValidatedQuery<z.infer<typeof searchQuerySchema>>(ctx);
      ctx.body = await services.search.search({ ...q, type });
    });
  }

  return router;
}
