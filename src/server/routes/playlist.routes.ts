import Router from '@koa/router';
import { z } from 'zod';
import type { Services } from '../../services/index.js';
import { validate, getValidatedQuery } from '../middleware/validate.js';

const booleanQuery = z.preprocess((value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === '' || normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
    if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  }
  return value;
}, z.boolean().default(true));

const pageSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(200).default(50),
  platform: z.enum(['qq', 'qishui', 'kugou', 'netease']).optional(),
  /** 默认拉取完整歌曲列表；传 false 时按 page/pageSize 分页 */
  all: booleanQuery,
});

/** /api/v1/playlists */
export function playlistRoutes(services: Services): Router {
  const router = new Router({ prefix: '/playlists' });

  router.get('/:id', validate(pageSchema), async (ctx) => {
    const q = getValidatedQuery<z.infer<typeof pageSchema>>(ctx);
    ctx.body = await services.playlist.getPlaylist(ctx.params.id!, q.page, q.pageSize, q.platform, q.all);
  });

  return router;
}
