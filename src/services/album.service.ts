import { notImplemented } from '../errors/index.js';
import type { AlbumDetail, Page, Song } from '../types/index.js';
import type { ServiceDeps } from './context.js';

/** 专辑服务 */
export class AlbumService {
  constructor(private readonly deps: ServiceDeps) {}

  async getAlbum(id: string): Promise<AlbumDetail> {
    void this.deps;
    throw notImplemented('album.getAlbum'); // TODO
  }

  async getAlbumSongs(id: string, page = 1, pageSize = 50): Promise<Page<Song>> {
    void id;
    void page;
    void pageSize;
    throw notImplemented('album.getAlbumSongs'); // TODO
  }
}
