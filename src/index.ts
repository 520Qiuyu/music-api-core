import type {
  AuthMethodDetail,
  LogoutResult,
  Platform,
  PlatformAuthState,
  QrcodePollResult,
  QrcodeSession,
  Session,
  UserProfile,
} from './types/auth.js';
import type {
  Album,
  AlbumDetail,
  Artist,
  ArtistDetail,
  Lyric,
  Page,
  Playlist,
  PlaylistDetail,
  QualityLevel,
  SearchRequest,
  Song,
  SongDetail,
  SongUrl,
} from './types/index.js';
import { createServices, type CreateServicesOptions } from './services/index.js';

export * from './types/index.js';
export { MusicApiError, ErrorCodes, isMusicApiError } from './errors/index.js';
export { createServices } from './services/index.js';
export { createProvider, listPlatforms, listProviders, PLATFORMS } from './providers/registry.js';
export type { IProvider } from './providers/base.js';

/**
 * SDK 客户端：与 HTTP 服务能力对等的编程接口。
 * 认证按平台区分：所有登录方法接受 platform 参数（可选，默认 defaultPlatform）。
 * 当前仅支持二维码登录与 Cookie 注入。
 */
export interface MusicClient {
  // 认证（平台相关，仅 qrcode + cookie）
  listPlatformAuthMethods(): { platform: Platform; methods: AuthMethodDetail[] }[];
  authState(platform?: Platform): Promise<PlatformAuthState>;
  loginByCookie(cookie: string, opts?: { platform?: Platform }): Promise<UserProfile>;
  qrcodeStart(platform?: Platform): Promise<QrcodeSession>;
  qrcodePoll(unikey: string, platform?: Platform): Promise<QrcodePollResult>;
  logout(platform?: Platform): Promise<LogoutResult | void>;
  profile(platform?: Platform): Promise<UserProfile | null>;
  exportSession(platform?: Platform): Session | null;
  restoreSession(session: Session, platform?: Platform): void;
  /** 关闭客户端并释放登录工作器等资源 */
  close(): Promise<void>;

  // 搜索
  search(req: SearchRequest): Promise<Page<Song>>;
  searchPlaylists(req: SearchRequest): Promise<Page<Playlist>>;
  searchArtists(req: SearchRequest): Promise<Page<Artist>>;
  searchAlbums(req: SearchRequest): Promise<Page<Album>>;

  // 歌曲
  getSong(id: string): Promise<SongDetail>;
  getSongQuality(id: string): Promise<QualityLevel[]>;
  getSongUrl(id: string, quality?: QualityLevel): Promise<SongUrl>;
  getSongUrls(ids: string[], quality?: QualityLevel): Promise<SongUrl[]>;
  getLyric(id: string): Promise<Lyric>;

  // 歌单
  getPlaylist(id: string, page?: number, pageSize?: number): Promise<PlaylistDetail>;
  getPlaylistSongs(id: string, page?: number, pageSize?: number): Promise<Page<Song>>;

  // 歌手
  getArtist(id: string): Promise<ArtistDetail>;
  getArtistSongs(id: string, page?: number, pageSize?: number): Promise<Page<Song>>;
  getArtistAlbums(id: string, page?: number, pageSize?: number): Promise<Page<Album>>;

  // 专辑
  getAlbum(id: string): Promise<AlbumDetail>;
  getAlbumSongs(id: string, page?: number, pageSize?: number): Promise<Page<Song>>;
}

/** 创建 SDK 客户端 */
export function createMusicClient(options: CreateServicesOptions = {}): MusicClient {
  const services = createServices(options);

  return {
    // 认证（平台相关，仅 qrcode + cookie）
    listPlatformAuthMethods: () => services.auth.listPlatformAuthMethods(),
    authState: (platform) => services.auth.authState(platform),
    loginByCookie: (cookie, opts) => services.auth.loginByCookie(cookie, opts),
    qrcodeStart: (platform) => services.auth.qrcodeStart(platform),
    qrcodePoll: (unikey, platform) => services.auth.qrcodePoll(unikey, platform),
    logout: (platform) => services.auth.logout(platform),
    profile: (platform) => services.auth.profile(platform),
    exportSession: (platform) => services.auth.exportSession(platform),
    restoreSession: (session, platform) => services.auth.restoreSession(session, platform),
    close: () => services.close(),

    // 搜索
    search: (req) => services.search.search({ ...req, type: 'song' }) as Promise<Page<Song>>,
    searchPlaylists: (req) => services.search.search({ ...req, type: 'playlist' }) as Promise<Page<Playlist>>,
    searchArtists: (req) => services.search.search({ ...req, type: 'artist' }) as Promise<Page<Artist>>,
    searchAlbums: (req) => services.search.search({ ...req, type: 'album' }) as Promise<Page<Album>>,

    // 歌曲
    getSong: (id) => services.song.getSong(id),
    getSongQuality: (id) => services.song.getSongQualities(id),
    getSongUrl: (id, quality) => services.song.getSongUrl(id, quality),
    getSongUrls: (ids, quality) => services.song.getSongUrls(ids, quality),
    getLyric: (id) => services.song.getLyric(id),

    // 歌单
    getPlaylist: (id, page, pageSize) => services.playlist.getPlaylist(id, page, pageSize),
    getPlaylistSongs: (id, page, pageSize) => services.playlist.getPlaylistSongs(id, page, pageSize),

    // 歌手
    getArtist: (id) => services.artist.getArtist(id),
    getArtistSongs: (id, page, pageSize) => services.artist.getArtistSongs(id, page, pageSize),
    getArtistAlbums: (id, page, pageSize) => services.artist.getArtistAlbums(id, page, pageSize),

    // 专辑
    getAlbum: (id) => services.album.getAlbum(id),
    getAlbumSongs: (id, page, pageSize) => services.album.getAlbumSongs(id, page, pageSize),
  };
}
