import Router from '@koa/router';
import type { Services } from '../../services/index.js';
import { listPlatforms } from '../../providers/registry.js';
import { authRoutes } from './auth.routes.js';
import { searchRoutes } from './search.routes.js';
import { songRoutes } from './song.routes.js';
import { playlistRoutes } from './playlist.routes.js';
import { artistRoutes } from './artist.routes.js';
import { albumRoutes } from './album.routes.js';

/** /api/v1 路由汇总（前缀由环境变量 API_PREFIX 决定，默认 /api/v1） */
export function apiRoutes(services: Services, prefix = '/api/v1'): Router {
  const router = new Router({ prefix });

  /** 平台列表（兼容旧路径 /providers） */
  router.get('/providers', async (ctx) => {
    ctx.body = listPlatforms();
  });
  router.get('/platforms', async (ctx) => {
    ctx.body = listPlatforms();
  });

  router.use(authRoutes(services).routes());
  router.use(searchRoutes(services).routes());
  router.use(songRoutes(services).routes());
  router.use(playlistRoutes(services).routes());
  router.use(artistRoutes(services).routes());
  router.use(albumRoutes(services).routes());

  return router;
}
