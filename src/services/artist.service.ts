import { ErrorCodes, MusicApiError } from '../errors/index.js';
import { cacheKey } from '../infra/cache.js';
import type { Album, ArtistDetail, Page, Song } from '../types/index.js';
import { resolveProvider, type ServiceDeps } from './context.js';

/** 歌手服务：详情、歌曲、专辑，含校验与缓存 */
export class ArtistService {
  constructor(private readonly deps: ServiceDeps) {}

  private requireId(id: string): string {
    const value = id.trim();
    if (!value) throw new MusicApiError(ErrorCodes.BAD_REQUEST, '歌手 ID 需为非空字符串');
    return value;
  }

  private checkPage(page: number, pageSize: number): void {
    if (!Number.isInteger(page) || page < 1) {
      throw new MusicApiError(ErrorCodes.BAD_REQUEST, 'page 应为正整数');
    }
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      throw new MusicApiError(ErrorCodes.BAD_REQUEST, 'pageSize 应为 1–100 的整数');
    }
  }

  async getArtist(id: string, platform?: string, all = true, page = 1, pageSize = 50): Promise<ArtistDetail> {
    const artistId = this.requireId(id);
    this.checkPage(page, pageSize);
    const provider = resolveProvider(this.deps, platform);
    const key = cacheKey('artist', provider.platform, artistId, 'detail', all ? 'all' : 'page', all ? 1 : page, pageSize);
    const cached = this.deps.cache.get<ArtistDetail>(key);
    if (cached) return cached;
    const detail = await provider.getArtist(artistId, page, pageSize, all);
    this.deps.cache.set(key, detail, 300);
    return detail;
  }

  async getArtistSongs(id: string, page = 1, pageSize = 50, platform?: string, all = true): Promise<Page<Song>> {
    const artistId = this.requireId(id);
    this.checkPage(page, pageSize);
    const provider = resolveProvider(this.deps, platform);
    const key = cacheKey('artist', provider.platform, artistId, 'songs', all ? 'all' : 'page', all ? 1 : page, pageSize);
    const cached = this.deps.cache.get<Page<Song>>(key);
    if (cached) return cached;
    const songs = await provider.getArtistSongs(artistId, page, pageSize, all);
    this.deps.cache.set(key, songs, 120);
    return songs;
  }

  async getArtistAlbums(id: string, page = 1, pageSize = 50, platform?: string): Promise<Page<Album>> {
    const artistId = this.requireId(id);
    this.checkPage(page, pageSize);
    const provider = resolveProvider(this.deps, platform);
    const key = cacheKey('artist', provider.platform, artistId, 'albums', page, pageSize);
    const cached = this.deps.cache.get<Page<Album>>(key);
    if (cached) return cached;
    const albums = await provider.getArtistAlbums(artistId, page, pageSize);
    this.deps.cache.set(key, albums, 300);
    return albums;
  }
}
