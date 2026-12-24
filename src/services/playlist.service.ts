import { notImplemented } from '../errors/index.js';
import type { Page, PlaylistDetail, Song } from '../types/index.js';
import type { ServiceDeps } from './context.js';

/** 歌单服务 */
export class PlaylistService {
  constructor(private readonly deps: ServiceDeps) {}

  async getPlaylist(id: string, page = 1, pageSize = 50): Promise<PlaylistDetail> {
    void this.deps;
    void page;
    void pageSize;
    throw notImplemented('playlist.getPlaylist'); // TODO
  }

  async getPlaylistSongs(id: string, page = 1, pageSize = 50): Promise<Page<Song>> {
    void id;
    void page;
    void pageSize;
    throw notImplemented('playlist.getPlaylistSongs'); // TODO
  }
}
