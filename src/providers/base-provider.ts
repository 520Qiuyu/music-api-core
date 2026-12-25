import { notImplemented } from '../errors/index.js';
import type {
  Album,
  AlbumDetail,
  Artist,
  ArtistDetail,
  AuthMethodDetail,
  Lyric,
  LogoutResult,
  Page,
  Platform,
  PlatformAuthState,
  PlatformCapabilities,
  Playlist,
  PlaylistDetail,
  QrcodePollResult,
  QrcodeSession,
  QualityLevel,
  SearchRequest,
  Session,
  Song,
  SongDetail,
  SongMediaType,
  SongUrl,
  UserProfile,
} from '../types/index.js';
import type { IProvider, ProviderDeps } from './base.js';

/**
 * Provider 基类：统一实现所有方法签名，默认抛 Not implemented。
 * 各平台 Provider 继承后按需覆盖（实现阶段填充）。
 */
export abstract class BaseProvider implements IProvider {
  abstract readonly name: string;
  abstract readonly platform: Platform;

  protected constructor(protected readonly deps: ProviderDeps) {}

  abstract capabilities(): PlatformCapabilities;

  // ── 认证 ──
  abstract authMethods(): AuthMethodDetail[];

  async authState(): Promise<PlatformAuthState> {
    const profile = await this.profile().catch(() => null);
    return {
      platform: this.platform,
      loggedIn: profile !== null,
      profile: profile ?? undefined,
      session: this.exportSession() ?? undefined,
      methods: this.authMethods(),
    };
  }

  // ── 认证（当前仅开放 Cookie 与二维码）──
  async loginByCookie(_cookie: string): Promise<UserProfile> {
    throw notImplemented(`${this.name}.loginByCookie`);
  }
  async qrcodeStart(): Promise<QrcodeSession> {
    throw notImplemented(`${this.name}.qrcodeStart`);
  }
  async qrcodePoll(_unikey: string): Promise<QrcodePollResult> {
    throw notImplemented(`${this.name}.qrcodePoll`);
  }
  async logout(): Promise<LogoutResult | void> {
    throw notImplemented(`${this.name}.logout`);
  }
  async profile(): Promise<UserProfile | null> {
    throw notImplemented(`${this.name}.profile`);
  }
  exportSession(): Session | null {
    return null;
  }
  restoreSession(_session: Session): void {
    // 默认无操作；各平台按需覆盖
  }
  async close(): Promise<void> {
    // 默认无长驻资源；使用后台工作器的 Provider 可覆盖
  }

  // ── 搜索 ──
  async search(_req: SearchRequest): Promise<Page<Song>> {
    throw notImplemented(`${this.name}.search`);
  }
  async searchPlaylists(_req: SearchRequest): Promise<Page<Playlist>> {
    throw notImplemented(`${this.name}.searchPlaylists`);
  }
  async searchArtists(_req: SearchRequest): Promise<Page<Artist>> {
    throw notImplemented(`${this.name}.searchArtists`);
  }
  async searchAlbums(_req: SearchRequest): Promise<Page<Album>> {
    throw notImplemented(`${this.name}.searchAlbums`);
  }

  // ── 歌曲 ──
  async getSong(_id: string, _type?: SongMediaType): Promise<SongDetail> {
    throw notImplemented(`${this.name}.getSong`);
  }
  async getSongQualities(_id: string): Promise<QualityLevel[]> {
    throw notImplemented(`${this.name}.getSongQualities`);
  }
  async getSongUrl(_id: string, _quality?: QualityLevel, _type?: SongMediaType): Promise<SongUrl> {
    throw notImplemented(`${this.name}.getSongUrl`);
  }
  async getLyric(_id: string): Promise<Lyric> {
    throw notImplemented(`${this.name}.getLyric`);
  }

  // ── 歌单 ──
  async getPlaylist(_id: string, _page: number, _pageSize: number, _all?: boolean): Promise<PlaylistDetail> {
    throw notImplemented(`${this.name}.getPlaylist`);
  }

  // ── 歌手 ──
  async getArtist(_id: string, _page?: number, _pageSize?: number, _all?: boolean): Promise<ArtistDetail> {
    throw notImplemented(`${this.name}.getArtist`);
  }
  async getArtistSongs(_id: string, _page?: number, _pageSize?: number, _all?: boolean): Promise<Page<Song>> {
    throw notImplemented(`${this.name}.getArtistSongs`);
  }
  async getArtistAlbums(_id: string, _page: number, _pageSize: number): Promise<Page<Album>> {
    throw notImplemented(`${this.name}.getArtistAlbums`);
  }

  // ── 专辑 ──
  async getAlbum(_id: string, _page?: number, _pageSize?: number, _all?: boolean): Promise<AlbumDetail> {
    throw notImplemented(`${this.name}.getAlbum`);
  }
  async getAlbumSongs(_id: string, _page?: number, _pageSize?: number): Promise<Page<Song>> {
    throw notImplemented(`${this.name}.getAlbumSongs`);
  }

  protected get http() {
    return this.deps.http;
  }
  protected get cache() {
    return this.deps.cache;
  }
  protected get store() {
    return this.deps.store;
  }
}
