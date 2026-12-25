import type { Song } from './song.js';

/** 歌词行 */
export interface LyricLine {
  /** 时间（毫秒） */
  time: number;
  text: string;
}

/**
 * 歌词响应：
 * - lrc：带时间标签的标准 LRC 文本
 * - txt：去除时间标签后的纯文本
 * - translate：存在翻译时返回翻译文本
 */
export interface Lyric {
  lrc: string;
  txt: string;
  translate?: string;
}
