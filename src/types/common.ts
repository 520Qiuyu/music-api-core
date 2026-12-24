/** 分页结果 */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  /** 游标分页的下一页游标（搜索等游标式接口返回） */
  nextCursor?: string;
  /** 本次搜索会话 ID；翻页时回传给 Provider 可复用同一搜索会话 */
  searchId?: string;
}

/** 音质等级（由低到高） */
export type QualityLevel =
  | 'low'
  | 'standard'
  | 'high'
  | 'lossless'
  | 'hires'
  | 'dolby'
  | 'master';

/** 音频格式 */
export type AudioFormat = 'mp3' | 'flac' | 'm4a' | 'ogg';

/** 统一成功响应（HTTP 层使用） */
export interface ApiOk<T> {
  code: 0;
  message: 'ok';
  data: T;
}

/** 统一错误响应（HTTP 层使用） */
export interface ApiErr {
  code: number;
  message: string;
  data?: unknown;
}

export type ApiResponse<T> = ApiOk<T> | ApiErr;

/** 音源能力声明 */
export interface ProviderCapabilities {
  name: string;
  displayName: string;
  features: {
    loginByPhone: boolean;
    loginByCookie: boolean;
    search: boolean;
    songUrl: boolean;
    lyric: boolean;
    playlist: boolean;
    artist: boolean;
    album: boolean;
    qualities: boolean;
  };
  qualityLevels: QualityLevel[];
}
