import type { IProvider } from '../providers/base.js';
import type { CacheProvider } from '../infra/cache.js';
import type { Logger } from '../infra/logger.js';
import type { DataStore } from '../infra/store.js';
import type { Platform } from '../types/index.js';

/** 服务层公共依赖 */
export interface ServiceDeps {
  /** 平台 → provider 实例映射 */
  providers: Map<Platform, IProvider>;
  /** 当前默认平台 */
  defaultPlatform: Platform;
  cache: CacheProvider;
  store: DataStore;
  logger: Logger;
}

/** 按平台解析 provider */
export function resolveProvider(deps: ServiceDeps, platform?: string): IProvider {
  const key = (platform ?? deps.defaultPlatform) as Platform;
  const provider = deps.providers.get(key);
  if (!provider) {
    throw new Error(`Unknown platform: ${platform}. Available: ${[...deps.providers.keys()].join(', ')}`);
  }
  return provider;
}

/** 服务能力容器（供 HTTP 层与 SDK 共用） */
export interface Services {
  auth: import('./auth.service.js').AuthService;
  search: import('./search.service.js').SearchService;
  song: import('./song.service.js').SongService;
  playlist: import('./playlist.service.js').PlaylistService;
  artist: import('./artist.service.js').ArtistService;
  album: import('./album.service.js').AlbumService;
  /** 全局数据 Store（内存 + 可选磁盘持久化） */
  store: DataStore;
  /** 关闭所有 Provider 并释放资源 */
  close(): Promise<void>;
}
