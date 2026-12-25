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

/** 媒体类型；仅汽水音乐歌单会混排 MV / 视频 */
export type SongMediaType = 'song' | 'mv' | 'video';

/** 歌曲基础信息 */
export interface Song {
  id: string;
  name: string;
  /** 汽水音乐歌单可能混有 MV / 视频，缺少歌手时返回 null */
  artists: ArtistBrief[] | null;
  /** MV / 视频不属于专辑，缺少专辑时返回 null */
  album: AlbumBrief | null;
  /** 时长（毫秒） */
  duration: number;
  coverUrl?: string;
  mvId?: string;
  /** 音源标识：netease | qq | kugou | mock */
  source: string;
  /** 媒体类型；仅汽水音乐设置：song=普通歌曲，mv=MV，video=短视频 */
  type?: SongMediaType;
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
  url: string;
  quality: QualityLevel;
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
