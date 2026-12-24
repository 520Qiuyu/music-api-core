import { notImplemented } from '../errors/index.js';
import type { Lyric, QualityLevel, SongDetail, SongUrl } from '../types/index.js';
import type { ServiceDeps } from './context.js';

/** 歌曲服务（详情/音质/链接/歌词，含缓存） */
export class SongService {
  constructor(private readonly deps: ServiceDeps) {}

  async getSong(id: string): Promise<SongDetail> {
    void this.deps;
    throw notImplemented('song.getSong'); // TODO
  }

  async getSongQualities(id: string): Promise<QualityLevel[]> {
    throw notImplemented('song.getSongQualities'); // TODO
  }

  async getSongUrl(id: string, quality?: QualityLevel): Promise<SongUrl> {
    void quality;
    throw notImplemented('song.getSongUrl'); // TODO: 默认取最高可用音质
  }

  async getSongUrls(ids: string[], quality?: QualityLevel): Promise<SongUrl[]> {
    void ids;
    void quality;
    throw notImplemented('song.getSongUrls'); // TODO: 并发 + 失败降级
  }

  async getLyric(id: string): Promise<Lyric> {
    throw notImplemented('song.getLyric'); // TODO
  }
}
