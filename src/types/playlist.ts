import type { Page, QualityLevel } from './common.js';
import type { Song } from './song.js';

/** 歌单基础信息 */
export interface Playlist {
  id: string;
  name: string;
  coverUrl?: string;
  /** 歌曲数量 */
  trackCount: number;
  /** 播放量 */
  playCount?: number;
  creator?: {
    id: string;
    name: string;
  };
  description?: string;
  source: string;
  raw?: unknown;
}

/** 歌单详情（含歌曲分页） */
export interface PlaylistDetail extends Playlist {
  songs: Page<Song>;
  tags?: string[];
  createTime?: number;
  updateTime?: number;
}
