import type { Page } from './common.js';
import type { AlbumBrief, Song } from './song.js';
import type { Album } from './album.js';

/** 歌手基础信息 */
export interface Artist {
  id: string;
  name: string;
  avatarUrl?: string;
  /** 粉丝数 */
  fansCount?: number;
  /** 简介 */
  briefDesc?: string;
  source: string;
  raw?: unknown;
}

/** 歌手详情 */
export interface ArtistDetail extends Artist {
  alias: string[];
  albumCount?: number;
  songCount?: number;
  mvCount?: number;
  /** 详情接口返回的热门歌曲 / 专辑（可选） */
  hotSongs?: Song[];
  hotAlbums?: Album[];
  /** 详情附带歌曲列表；all=true 时包含全部已获取歌曲 */
  songs?: Page<Song>;
}

/** 歌手作品聚合 */
export interface ArtistWorks {
  songs: Page<Song>;
  albums: Page<Album>;
}
