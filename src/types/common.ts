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

/** 通用项目音质等级 */
export const COMMON_QUALITY_LEVELS = [
  'low', 'standard', 'high', 'lossless', 'hires', 'dolby', 'master',
] as const;

/** 汽水音乐上游原始音质标识，保持原样，不做跨平台映射 */
export const QISHUI_QUALITY_LEVELS = [
  'medium', 'higher', 'highest', 'lossless', 'hi_res', 'spatial',
] as const;

/** 汽水视频流原始清晰度标识（video_v2） */
export const QISHUI_VIDEO_QUALITY_LEVELS = [
  'normal', 'lower', 'lowest', 'adapt_lower', 'adapt', 'adapt_lowest', 'ultra',
] as const;

/** 所有支持的音质等级（通用等级 + 汽水原始等级） */
export const QUALITY_LEVELS = [
  ...COMMON_QUALITY_LEVELS,
  ...QISHUI_QUALITY_LEVELS,
  ...QISHUI_VIDEO_QUALITY_LEVELS,
] as const;

export type QualityLevel = typeof QUALITY_LEVELS[number];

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
