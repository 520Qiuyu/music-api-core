import { createHttpClient } from '../infra/http.js';
import { createMemoryCache, type CacheProvider } from '../infra/cache.js';
import { createLogger, type Logger } from '../infra/logger.js';
import { GlobalStore, type DataStore } from '../infra/store.js';
import { createProvider, PLATFORMS } from '../providers/registry.js';
import type { IProvider } from '../providers/base.js';
import type { Platform } from '../types/index.js';
import type { Services, ServiceDeps } from './context.js';
import { AuthService } from './auth.service.js';
import { SearchService } from './search.service.js';
import { SongService } from './song.service.js';
import { PlaylistService } from './playlist.service.js';
import { ArtistService } from './artist.service.js';
import { AlbumService } from './album.service.js';

export * from './context.js';
export { AuthService } from './auth.service.js';
export { SearchService } from './search.service.js';
export { SongService } from './song.service.js';
export { PlaylistService } from './playlist.service.js';
export { ArtistService } from './artist.service.js';
export { AlbumService } from './album.service.js';

export interface CreateServicesOptions {
  /** 默认平台 */
  provider?: Platform | string;
  /** 需要启用的平台列表（默认全部四个） */
  platforms?: (Platform | string)[];
  cache?: CacheProvider;
  logger?: Logger;
  http?: ReturnType<typeof createHttpClient>;
  /** 直接注入自定义 Store（测试或宿主集成） */
  store?: DataStore;
  /** 全局 Store 持久化文件；省略且未注入 store 时使用纯内存 Store */
  storeFile?: string;
  /** 定时写回间隔（毫秒） */
  storeFlushIntervalMs?: number;
}

/** 组装服务层（HTTP 层与 SDK 共用同一入口） */
export function createServices(options: CreateServicesOptions = {}): Services {
  const cache = options.cache ?? createMemoryCache({ ttl: 300, max: 1000 });
  const logger = options.logger ?? createLogger('info');
  const http = options.http ?? createHttpClient();
  const store = options.store ?? new GlobalStore({
    file: options.storeFile,
    flushIntervalMs: options.storeFlushIntervalMs,
    logger,
  });

  const platformList = (options.platforms ?? PLATFORMS) as Platform[];
  const providers = new Map<Platform, IProvider>();
  for (const p of platformList) {
    providers.set(p, createProvider(p, { http, cache, store }));
  }

  const defaultPlatform = (options.provider ?? platformList[0] ?? 'netease') as Platform;

  const deps: ServiceDeps = { providers, defaultPlatform, cache, store, logger };

  return {
    auth: new AuthService(deps),
    search: new SearchService(deps),
    song: new SongService(deps),
    playlist: new PlaylistService(deps),
    artist: new ArtistService(deps),
    album: new AlbumService(deps),
    store,
    close: async () => {
      try {
        await Promise.all([...providers.values()].map((provider) => provider.close()));
      } finally {
        await store.close();
      }
    },
  };
}
