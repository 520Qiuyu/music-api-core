/** 歌手简要信息 */
export interface ArtistBrief {
  id: string;
  name: string;
}

/** 专辑简要信息 */
export interface AlbumBrief {
  id: string;
  name: string;
  coverUrl?: string;
}

/** 歌曲基础信息 */
export interface Song {
  id: string;
  name: string;
  artists: ArtistBrief[];
  album: AlbumBrief;
  /** 时长（毫秒） */
  duration: number;
  coverUrl?: string;
  mvId?: string;
  /** 音源标识：netease | qq | kugou | mock */
  source: string;
  /** 原始信息（上游返回透传，可选携带） */
  raw?: unknown;
}

/** 歌曲详细信息 */
export interface SongDetail extends Song {
  /** 文件大小（字节，按最高可得音质） */
  size?: number;
  /** 可选音质 */
  quality: QualityLevelExt[];
  /** 别名 */
  alias: string[];
  /** 版权信息 */
  copyright?: {
    fee: number;
    noCopyrightRcmd?: string;
  };
}

import type { QualityLevel } from './common.js';
import type { Platform } from './auth.js';

/** 音质 + 附加信息（大小/码率） */
export interface QualityLevelExt {
  level: QualityLevel;
  /** 码率（bps） */
  br?: number;
  /** 大小（字节） */
  size?: number;
  format?: string;
}

/** 播放链接 */
export interface SongUrl {
  songId: string;
  url: string;
  quality: QualityLevel;
  /** 文件大小（字节） */
  size: number;
  format: 'mp3' | 'flac' | 'm4a' | 'ogg';
  /** 链接过期时间（unix 毫秒） */
  expiresAt: number;
  /** 码率（bps） */
  br: number;
}

/** 搜索类型 */
export type SearchType = 'song' | 'playlist' | 'artist' | 'album';

/** 搜索请求 */
export interface SearchRequest {
  keyword: string;
  type?: SearchType;
  page?: number;
  pageSize?: number;
  /** 目标平台；省略时使用服务的默认平台 */
  platform?: Platform;
  /** 游标式接口的下一页游标；省略时按 page 从首页游标开始取 */
  cursor?: string;
  /** 上游搜索会话 ID；翻页时传回上一页返回的 searchId */
  searchId?: string;
}
