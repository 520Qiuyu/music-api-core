import type {
  Album,
  Artist,
  AuthMethodDetail,
  LogoutResult,
  Page,
  Platform,
  PlatformCapabilities,
  Playlist,
  QrcodePollResult,
  QrcodeSession,
  SearchRequest,
  Session,
  Song,
  UserProfile,
} from '../../types/index.js';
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
 * 已实现：二维码登录、Cookie 注入、会话校验与四类型搜索。
 * TODO: 歌曲 / 歌单 / 歌手 / 专辑等其余业务接口按统一契约逐步接入。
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
      cookieProvider: () => this.login.exportSession()?.cookie,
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
      qualityLevels: ['low', 'standard', 'high', 'lossless'],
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
}
