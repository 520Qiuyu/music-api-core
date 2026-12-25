import { ErrorCodes, MusicApiError } from '../errors/index.js';
import { cacheKey } from '../infra/cache.js';
import type { PlaylistDetail } from '../types/index.js';
import { resolveProvider, type ServiceDeps } from './context.js';

/** 歌单服务：歌单信息与歌曲列表一次返回，含参数校验与缓存 */
export class PlaylistService {
  constructor(private readonly deps: ServiceDeps) {}

  async getPlaylist(id: string, page = 1, pageSize = 50, platform?: string, all = true): Promise<PlaylistDetail> {
    const playlistId = id.trim();
    if (!playlistId) {
      throw new MusicApiError(ErrorCodes.BAD_REQUEST, '歌单 ID 需为非空字符串');
    }
    if (!Number.isInteger(page) || page < 1) {
      throw new MusicApiError(ErrorCodes.BAD_REQUEST, 'page 应为正整数');
    }
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 200) {
      throw new MusicApiError(ErrorCodes.BAD_REQUEST, 'pageSize 应为 1–200 的整数');
    }

    const provider = resolveProvider(this.deps, platform);
    const effectivePage = all ? 1 : page;
    const key = cacheKey('playlist', provider.platform, playlistId, effectivePage, pageSize, all ? 'all' : 'page');
    const cached = this.deps.cache.get<PlaylistDetail>(key);
    if (cached) return cached;

    const detail = await provider.getPlaylist(playlistId, effectivePage, pageSize, all);
    this.deps.cache.set(key, detail, 300);
    return detail;
  }
}
