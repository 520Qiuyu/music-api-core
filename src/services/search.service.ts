import { notImplemented } from '../errors/index.js';
import type {
  Album,
  Artist,
  Page,
  Playlist,
  SearchRequest,
  Song,
} from '../types/index.js';
import type { ServiceDeps } from './context.js';

/** 搜索服务（含缓存） */
export class SearchService {
  constructor(private readonly deps: ServiceDeps) {}

  async searchSongs(req: SearchRequest): Promise<Page<Song>> {
    void this.deps;
    throw notImplemented('search.searchSongs'); // TODO: cache + provider.search
  }

  async searchPlaylists(req: SearchRequest): Promise<Page<Playlist>> {
    throw notImplemented('search.searchPlaylists'); // TODO
  }

  async searchArtists(req: SearchRequest): Promise<Page<Artist>> {
    throw notImplemented('search.searchArtists'); // TODO
  }

  async searchAlbums(req: SearchRequest): Promise<Page<Album>> {
    throw notImplemented('search.searchAlbums'); // TODO
  }
}
