import type { Page } from './common.js';
import type { ArtistBrief, Song } from './song.js';

/** 专辑基础信息 */
export interface Album {
  id: string;
  name: string;
  coverUrl?: string;
  artists: ArtistBrief[];
  /** 发行时间（unix 毫秒） */
  publishTime?: number;
  /** 歌曲数量 */
  songCount?: number;
  source: string;
  raw?: unknown;
}

/** 专辑详情（含歌曲） */
export interface AlbumDetail extends Album {
  songs: Page<Song>;
  description?: string;
  company?: string;
  subType?: string;
}
