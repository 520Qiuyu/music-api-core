import Router from '@koa/router';
import { z } from 'zod';
import type { Services } from '../../services/index.js';
import { validate, getValidatedQuery } from '../middleware/validate.js';

const searchQuerySchema = z.object({
  keyword: z.string().min(1),
  type: z.enum(['song', 'playlist', 'artist', 'album']).default('song'),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(30),
});

/** /api/v1/search */
export function searchRoutes(services: Services): Router {
  const router = new Router({ prefix: '/search' });

  router.get('/', validate(searchQuerySchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof searchQuerySchema>>(ctx);
    const req = { keyword: q.keyword, page: q.page, pageSize: q.pageSize };
    switch (q.type) {
      case 'playlist':
        ctx.body = await services.search.searchPlaylists(req);
        break;
      case 'artist':
        ctx.body = await services.search.searchArtists(req);
        break;
      case 'album':
        ctx.body = await services.search.searchAlbums(req);
        break;
      default:
        ctx.body = await services.search.searchSongs(req);
    }
  });

  router.get('/songs', validate(searchQuerySchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof searchQuerySchema>>(ctx);
    ctx.body = await services.search.searchSongs({ keyword: q.keyword, page: q.page, pageSize: q.pageSize });
  });

  router.get('/playlists', validate(searchQuerySchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof searchQuerySchema>>(ctx);
    ctx.body = await services.search.searchPlaylists({ keyword: q.keyword, page: q.page, pageSize: q.pageSize });
  });

  router.get('/artists', validate(searchQuerySchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof searchQuerySchema>>(ctx);
    ctx.body = await services.search.searchArtists({ keyword: q.keyword, page: q.page, pageSize: q.pageSize });
  });

  router.get('/albums', validate(searchQuerySchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof searchQuerySchema>>(ctx);
    ctx.body = await services.search.searchAlbums({ keyword: q.keyword, page: q.page, pageSize: q.pageSize });
  });

  return router;
}
