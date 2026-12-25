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
  SongMediaType,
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
  getSong(id: string, platform?: Platform, type?: SongMediaType): Promise<SongDetail>;
  getSongQuality(id: string, platform?: Platform): Promise<QualityLevel[]>;
  getSongUrl(id: string, quality?: QualityLevel, platform?: Platform, type?: SongMediaType): Promise<SongUrl>;
  getSongUrls(ids: string[], quality?: QualityLevel, platform?: Platform, type?: SongMediaType): Promise<SongUrl[]>;
  getLyric(id: string, platform?: Platform): Promise<Lyric>;

  // 歌单
  /** all 默认 true 获取完整歌曲列表；传 false 时按 page/pageSize 分页 */
  getPlaylist(id: string, page?: number, pageSize?: number, platform?: Platform, all?: boolean): Promise<PlaylistDetail>;

  // 歌手
  /** all 默认 true 加载全部歌曲；all=false 时按 page/pageSize 只加载一页 */
  getArtist(id: string, platform?: Platform, all?: boolean, page?: number, pageSize?: number): Promise<ArtistDetail>;
  /** all 默认 true 返回全部歌曲；all=false 时按 page/pageSize 只返回一页 */
  getArtistSongs(id: string, page?: number, pageSize?: number, platform?: Platform, all?: boolean): Promise<Page<Song>>;
  getArtistAlbums(id: string, page?: number, pageSize?: number, platform?: Platform): Promise<Page<Album>>;

  // 专辑
  /** all 默认 true 返回全部歌曲；all=false 时按 page/pageSize 只返回一页 */
  getAlbum(id: string, platform?: Platform, all?: boolean, page?: number, pageSize?: number): Promise<AlbumDetail>;
  getAlbumSongs(id: string, page?: number, pageSize?: number, platform?: Platform): Promise<Page<Song>>;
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
    getSong: (id, platform, type) => services.song.getSong(id, platform, type),
    getSongQuality: (id, platform) => services.song.getSongQualities(id, platform),
    getSongUrl: (id, quality, platform, type) => services.song.getSongUrl(id, quality, platform, type),
    getSongUrls: (ids, quality, platform, type) => services.song.getSongUrls(ids, quality, platform, type),
    getLyric: (id, platform) => services.song.getLyric(id, platform),

    // 歌单
    getPlaylist: (id, page, pageSize, platform, all) => services.playlist.getPlaylist(id, page, pageSize, platform, all),

    // 歌手
    getArtist: (id, platform, all, page, pageSize) => services.artist.getArtist(id, platform, all, page, pageSize),
    getArtistSongs: (id, page, pageSize, platform, all) => services.artist.getArtistSongs(id, page, pageSize, platform, all),
    getArtistAlbums: (id, page, pageSize, platform) => services.artist.getArtistAlbums(id, page, pageSize, platform),

    // 专辑
    getAlbum: (id, platform, all, page, pageSize) => services.album.getAlbum(id, platform, all, page, pageSize),
    getAlbumSongs: (id, page, pageSize, platform) => services.album.getAlbumSongs(id, page, pageSize, platform),
  };
}
