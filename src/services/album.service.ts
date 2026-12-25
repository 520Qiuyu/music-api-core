import { ErrorCodes, MusicApiError } from '../errors/index.js';
import { cacheKey } from '../infra/cache.js';
import type { AlbumDetail, Page, Song } from '../types/index.js';
import { resolveProvider, type ServiceDeps } from './context.js';

/** 专辑服务：专辑详情（含歌曲）与歌曲列表 */
export class AlbumService {
  constructor(private readonly deps: ServiceDeps) {}

  private requireId(id: string): string {
    const value = id.trim();
    if (!value) throw new MusicApiError(ErrorCodes.BAD_REQUEST, '专辑 ID 需为非空字符串');
    return value;
  }

  async getAlbum(id: string, platform?: string, all = true, page = 1, pageSize = 50): Promise<AlbumDetail> {
    const albumId = this.requireId(id);
    if (!Number.isInteger(page) || page < 1) {
      throw new MusicApiError(ErrorCodes.BAD_REQUEST, 'page 应为正整数');
    }
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 200) {
      throw new MusicApiError(ErrorCodes.BAD_REQUEST, 'pageSize 应为 1–200 的整数');
    }
    const provider = resolveProvider(this.deps, platform);
    const key = cacheKey('album', provider.platform, albumId, 'detail', all ? 'all' : 'page', all ? 1 : page, pageSize);
    const cached = this.deps.cache.get<AlbumDetail>(key);
    if (cached) return cached;
    const detail = await provider.getAlbum(albumId, page, pageSize, all);
    this.deps.cache.set(key, detail, 300);
    return detail;
  }

  async getAlbumSongs(id: string, page = 1, pageSize = 50, platform?: string): Promise<Page<Song>> {
    const albumId = this.requireId(id);
    if (!Number.isInteger(page) || page < 1) {
      throw new MusicApiError(ErrorCodes.BAD_REQUEST, 'page 应为正整数');
    }
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 200) {
      throw new MusicApiError(ErrorCodes.BAD_REQUEST, 'pageSize 应为 1–200 的整数');
    }
    const provider = resolveProvider(this.deps, platform);
    const key = cacheKey('album', provider.platform, albumId, 'songs', page, pageSize);
    const cached = this.deps.cache.get<Page<Song>>(key);
    if (cached) return cached;
    const songs = await provider.getAlbumSongs(albumId, page, pageSize);
    this.deps.cache.set(key, songs, 300);
    return songs;
  }
}
