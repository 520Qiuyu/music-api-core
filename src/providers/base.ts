import type {
  Album,
  AlbumDetail,
  Artist,
  ArtistDetail,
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

/**
 * 音源适配器统一接口（单平台实例）。
 * 认证是平台相关的：每个平台有自己的登录方式组合，由 capabilities() 声明。
 */
export interface IProvider {
  readonly name: string;
  readonly platform: Platform;

  /** 平台能力（含鉴权方式声明） */
  capabilities(): PlatformCapabilities;

  // ── 认证（平台相关）──
  // 当前仅支持 Cookie 注入与二维码登录；password/sms/email 暂不开放。
  /** 支持的鉴权方式 */
  authMethods(): import('../types/auth.js').AuthMethodDetail[];
  /** 当前鉴权状态 */
  authState(): Promise<PlatformAuthState>;

  /** Cookie 注入 */
  loginByCookie(cookie: string): Promise<UserProfile>;
  /** 二维码登录：获取二维码 */
  qrcodeStart(): Promise<QrcodeSession>;
  /** 二维码登录：轮询状态 */
  qrcodePoll(unikey: string): Promise<QrcodePollResult>;
  /** 登出（汽水音乐返回上游注销确认结果，骨架 Provider 抛出未实现） */
  logout(): Promise<LogoutResult | void>;
  /** 当前用户（未登录返回 null） */
  profile(): Promise<UserProfile | null>;
  /** 导出/恢复会话 */
  exportSession(): Session | null;
  restoreSession(session: Session): void;
  /** 释放 Provider 的长驻资源（例如登录用 jsdom 窗口） */
  close(): Promise<void>;

  // ── 搜索 ──
  search(req: SearchRequest): Promise<Page<Song>>;
  searchPlaylists(req: SearchRequest): Promise<Page<Playlist>>;
  searchArtists(req: SearchRequest): Promise<Page<Artist>>;
  searchAlbums(req: SearchRequest): Promise<Page<Album>>;

  // ── 歌曲 ──
  getSong(id: string, type?: SongMediaType): Promise<SongDetail>;
  getSongQualities(id: string): Promise<QualityLevel[]>;
  getSongUrl(id: string, quality?: QualityLevel, type?: SongMediaType): Promise<SongUrl>;
  getLyric(id: string): Promise<Lyric>;

  // ── 歌单 ──
  getPlaylist(id: string, page: number, pageSize: number, all?: boolean): Promise<PlaylistDetail>;

  // ── 歌手 ──
  getArtist(id: string, page?: number, pageSize?: number, all?: boolean): Promise<ArtistDetail>;
  getArtistSongs(id: string, page?: number, pageSize?: number, all?: boolean): Promise<Page<Song>>;
  getArtistAlbums(id: string, page: number, pageSize: number): Promise<Page<Album>>;

  // ── 专辑 ──
  getAlbum(id: string, page?: number, pageSize?: number, all?: boolean): Promise<AlbumDetail>;
  getAlbumSongs(id: string, page?: number, pageSize?: number): Promise<Page<Song>>;
}

/** Provider 公共依赖 */
export interface ProviderDeps {
  http: import('../infra/http-types.js').HttpClient;
  cache: import('../infra/cache.js').CacheProvider;
  /** 全局持久化 Store */
  store: import('../infra/store.js').DataStore;
}
