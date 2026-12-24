import type { Song } from './song.js';

/** 歌词行 */
export interface LyricLine {
  /** 时间（毫秒） */
  time: number;
  text: string;
}

/** 歌词 */
export interface Lyric {
  songId: string;
  lines: LyricLine[];
  /** 原始歌词文本（lrc / 翻译 / 音译） */
  raw?: {
    lrc?: string;
    tlyric?: string;
    romalrc?: string;
  };
}
