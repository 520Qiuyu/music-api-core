import type { Page } from './common.js';
import type { Song } from './song.js';
import type { Playlist } from './playlist.js';
import type { Artist } from './artist.js';
import type { Album } from './album.js';

/** 按 SearchRequest.type 区分结果的搜索返回联合类型 */
export type SearchResult = Page<Song> | Page<Playlist> | Page<Artist> | Page<Album>;
