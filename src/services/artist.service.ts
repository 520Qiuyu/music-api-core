import { notImplemented } from '../errors/index.js';
import type { Album, ArtistDetail, Page, Song } from '../types/index.js';
import type { ServiceDeps } from './context.js';

/** 歌手服务 */
export class ArtistService {
  constructor(private readonly deps: ServiceDeps) {}

  async getArtist(id: string): Promise<ArtistDetail> {
    void this.deps;
    throw notImplemented('artist.getArtist'); // TODO
  }

  async getArtistSongs(id: string, page = 1, pageSize = 50): Promise<Page<Song>> {
    void id;
    void page;
    void pageSize;
    throw notImplemented('artist.getArtistSongs'); // TODO
  }

  async getArtistAlbums(id: string, page = 1, pageSize = 50): Promise<Page<Album>> {
    void id;
    void page;
    void pageSize;
    throw notImplemented('artist.getArtistAlbums'); // TODO
  }
}
