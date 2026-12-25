import type {
  Album,
  AlbumDetail,
  Artist,
  ArtistDetail,
  AuthMethodDetail,
  LogoutResult,
  Lyric,
  Page,
  Platform,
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
} from '../../types/index.js';
import { QISHUI_QUALITY_LEVELS } from '../../types/index.js';
import { ErrorCodes, MusicApiError } from '../../errors/index.js';
import { BaseProvider } from '../base-provider.js';
import type { ProviderDeps } from '../base.js';
import { QishuiBusinessClient, QishuiBusinessError } from './business-client.js';
import { QishuiLoginClient, QishuiLoginError } from './login-client.js';

function normalizeLoginError(error: unknown, action: string): MusicApiError {
  if (error instanceof MusicApiError) return error;
  if (error instanceof QishuiLoginError) {
    const detail = error.upstreamCode === undefined
      ? error.code
      : `${error.code}:${String(error.upstreamCode)}`;
    return new MusicApiError(ErrorCodes.UPSTREAM, `汽水音乐${action}失败（${detail}）`, 502, error);
  }
  return new MusicApiError(ErrorCodes.UPSTREAM, `汽水音乐${action}暂不可用`, 502, error);
}

function normalizeBusinessError(error: unknown, action: string): MusicApiError {
  if (error instanceof MusicApiError) return error;
  if (error instanceof QishuiBusinessError) {
    const detail = error.upstreamCode === undefined
      ? error.code
      : `${error.code}:${String(error.upstreamCode)}`;
    return new MusicApiError(ErrorCodes.UPSTREAM, `汽水音乐${action}失败（${detail}）`, 502, error);
  }
  return new MusicApiError(ErrorCodes.UPSTREAM, `汽水音乐${action}暂不可用`, 502, error);
}

/**
 * 汽水音乐 Provider。
 * 已实现：登录与登出、四类型搜索、歌曲详情/音质/链接/歌词、歌单、歌手与专辑。
 */
export class QishuiProvider extends BaseProvider {
  readonly name = 'qishui';
  readonly platform: Platform = 'qishui';
  private readonly login: QishuiLoginClient;
  private readonly business: QishuiBusinessClient;

  constructor(deps: ProviderDeps) {
    super(deps);
    const timeoutValue = Number(process.env.QISHUI_TIMEOUT_MS || 12000);
    const timeout = Number.isFinite(timeoutValue) && timeoutValue > 0 ? timeoutValue : 12000;
    const deviceId = process.env.QISHUI_DEVICE_ID || process.env.SODA_DEVICE_ID || '7000000000000001';
    const installId = process.env.QISHUI_INSTALL_ID || process.env.SODA_INSTALL_ID || '';
    const versionName = process.env.QISHUI_VERSION_NAME || process.env.SODA_VERSION_NAME || '4.0.0';
    const versionCode = process.env.QISHUI_VERSION_CODE || process.env.SODA_VERSION_CODE || '40000000';
    this.login = new QishuiLoginClient({
      deviceId,
      installId,
      versionName,
      versionCode,
      timeout,
      store: deps.store,
    });
    this.business = new QishuiBusinessClient({
      deviceId,
      installId,
      versionName,
      versionCode,
      timeout,
      cookieProvider: () => this.login.getCookie(),
    });
  }

  capabilities(): PlatformCapabilities {
    return {
      name: this.name,
      platform: this.platform,
      displayName: '汽水音乐',
      features: {
        loginByPhone: true,
        loginByCookie: true,
        search: true,
        songUrl: true,
        lyric: true,
        playlist: true,
        artist: true,
        album: true,
        qualities: true,
      },
      qualityLevels: [...QISHUI_QUALITY_LEVELS],
      authMethods: this.authMethods(),
    };
  }

  authMethods(): AuthMethodDetail[] {
    return [
      { method: 'qrcode', supported: true, note: '汽水音乐 App/抖音扫码登录' },
      { method: 'cookie', supported: true, note: '注入汽水音乐 Cookie' },
    ];
  }

  private async runLogin<T>(action: string, task: () => Promise<T>): Promise<T> {
    try {
      return await task();
    } catch (error) {
      throw normalizeLoginError(error, action);
    }
  }

  override async loginByCookie(cookie: string): Promise<UserProfile> {
    return this.runLogin('Cookie 登录', () => this.login.loginByCookie(cookie));
  }

  override async qrcodeStart(): Promise<QrcodeSession> {
    return this.runLogin('获取二维码', () => this.login.qrcodeStart());
  }

  override async qrcodePoll(unikey: string): Promise<QrcodePollResult> {
    return this.runLogin('轮询二维码', () => this.login.qrcodePoll(unikey));
  }

  override async logout(): Promise<LogoutResult> {
    return this.login.logout();
  }

  override async profile(): Promise<UserProfile | null> {
    return this.login.profile();
  }

  override exportSession(): Session | null {
    return this.login.exportSession();
  }

  override restoreSession(session: Session): void {
    this.login.restoreSession(session);
  }

  override async close(): Promise<void> {
    await this.login.close();
  }

  private async runBusiness<T>(action: string, task: () => Promise<T>): Promise<T> {
    try {
      return await task();
    } catch (error) {
      throw normalizeBusinessError(error, action);
    }
  }

  override async search(req: SearchRequest): Promise<Page<Song>> {
    return this.runBusiness('搜索歌曲', () => this.business.search({ ...req, type: 'song' }) as Promise<Page<Song>>);
  }

  override async searchPlaylists(req: SearchRequest): Promise<Page<Playlist>> {
    return this.runBusiness('搜索歌单', () => this.business.search({ ...req, type: 'playlist' }) as Promise<Page<Playlist>>);
  }

  override async searchArtists(req: SearchRequest): Promise<Page<Artist>> {
    return this.runBusiness('搜索歌手', () => this.business.search({ ...req, type: 'artist' }) as Promise<Page<Artist>>);
  }

  override async searchAlbums(req: SearchRequest): Promise<Page<Album>> {
    return this.runBusiness('搜索专辑', () => this.business.search({ ...req, type: 'album' }) as Promise<Page<Album>>);
  }

  override async getPlaylist(id: string, page: number, pageSize: number, all = true): Promise<PlaylistDetail> {
    return this.runBusiness('获取歌单详情', () => this.business.getPlaylist(id, page, pageSize, all));
  }

  override async getSong(id: string, type: SongMediaType = 'song'): Promise<SongDetail> {
    return this.runBusiness('获取歌曲详情', () => this.business.getSong(id, type));
  }

  override async getSongQualities(id: string): Promise<QualityLevel[]> {
    return this.runBusiness('获取歌曲音质', () => this.business.getSongQualities(id));
  }

  override async getSongUrl(id: string, quality?: QualityLevel, type: SongMediaType = 'song'): Promise<SongUrl> {
    return this.runBusiness('获取歌曲链接', () => this.business.getSongUrl(id, quality, type));
  }

  override async getLyric(id: string): Promise<Lyric> {
    return this.runBusiness('获取歌词', () => this.business.getLyric(id));
  }

  override async getArtist(id: string, page = 1, pageSize = 50, all = true): Promise<ArtistDetail> {
    return this.runBusiness('获取歌手详情', () => this.business.getArtist(id, page, pageSize, all));
  }

  override async getArtistSongs(id: string, page = 1, pageSize = 50, all = true): Promise<Page<Song>> {
    return this.runBusiness('获取歌手歌曲', () => this.business.getArtistSongs(id, page, pageSize, all));
  }

  override async getArtistAlbums(id: string, page: number, pageSize: number): Promise<Page<Album>> {
    return this.runBusiness('获取歌手专辑', () => this.business.getArtistAlbums(id, page, pageSize));
  }

  override async getAlbum(id: string, page = 1, pageSize = 50, all = true): Promise<AlbumDetail> {
    return this.runBusiness('获取专辑详情', () => this.business.getAlbum(id, page, pageSize, all));
  }

  override async getAlbumSongs(id: string, page = 1, pageSize = 50): Promise<Page<Song>> {
    return this.runBusiness('获取专辑歌曲', () => this.business.getAlbumSongs(id, page, pageSize));
  }
}
