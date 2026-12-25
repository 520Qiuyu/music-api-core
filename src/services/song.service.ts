import { ErrorCodes, MusicApiError } from '../errors/index.js';
import { cacheKey } from '../infra/cache.js';
import type { Lyric, QualityLevel, SongDetail, SongMediaType, SongUrl } from '../types/index.js';
import { resolveProvider, type ServiceDeps } from './context.js';

/** 歌曲服务（详情/音质/链接/歌词，含缓存） */
export class SongService {
  constructor(private readonly deps: ServiceDeps) {}

  private requireId(id: string): string {
    const value = id.trim();
    if (!value) throw new MusicApiError(ErrorCodes.BAD_REQUEST, '歌曲 ID 需为非空字符串');
    return value;
  }

  async getSong(id: string, platform?: string, type: SongMediaType = 'song'): Promise<SongDetail> {
    const songId = this.requireId(id);
    const provider = resolveProvider(this.deps, platform);
    const key = cacheKey('song', provider.platform, songId, type);
    const cached = this.deps.cache.get<SongDetail>(key);
    if (cached) return cached;
    const detail = await provider.getSong(songId, type);
    this.deps.cache.set(key, detail, 300);
    return detail;
  }

  async getSongQualities(id: string, platform?: string): Promise<QualityLevel[]> {
    const songId = this.requireId(id);
    const provider = resolveProvider(this.deps, platform);
    const key = cacheKey('song', provider.platform, songId, 'qualities');
    const cached = this.deps.cache.get<QualityLevel[]>(key);
    if (cached) return cached;
    const qualities = await provider.getSongQualities(songId);
    this.deps.cache.set(key, qualities, 300);
    return qualities;
  }

  async getSongUrl(id: string, quality?: QualityLevel, platform?: string, type: SongMediaType = 'song'): Promise<SongUrl> {
    const songId = this.requireId(id);
    const provider = resolveProvider(this.deps, platform);
    const key = cacheKey('song', provider.platform, songId, 'url', type, quality ?? 'default');
    const cached = this.deps.cache.get<SongUrl>(key);
    if (cached) return cached;
    const result = await provider.getSongUrl(songId, quality, type);
    this.deps.cache.set(key, result, 60);
    return result;
  }

  async getSongUrls(ids: string[], quality?: QualityLevel, platform?: string, type: SongMediaType = 'song'): Promise<SongUrl[]> {
    const settled = await Promise.allSettled(ids.map((id) => this.getSongUrl(id, quality, platform, type)));
    return settled
      .filter((item): item is PromiseFulfilledResult<SongUrl> => item.status === 'fulfilled')
      .map((item) => item.value);
  }

  async getLyric(id: string, platform?: string): Promise<Lyric> {
    const songId = this.requireId(id);
    const provider = resolveProvider(this.deps, platform);
    const key = cacheKey('song', provider.platform, songId, 'lyric');
    const cached = this.deps.cache.get<Lyric>(key);
    if (cached) return cached;
    const lyric = await provider.getLyric(songId);
    this.deps.cache.set(key, lyric, 300);
    return lyric;
  }
}
