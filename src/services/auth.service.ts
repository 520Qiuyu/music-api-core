import type {
  AuthMethodDetail,
  LogoutResult,
  Platform,
  PlatformAuthState,
  QrcodePollResult,
  QrcodeSession,
  Session,
  UserProfile,
} from '../types/auth.js';
import { resolveProvider, type ServiceDeps } from './context.js';

/**
 * 认证服务（平台相关）。
 * 所有方法接受 platform 参数（可选，默认 defaultPlatform），
 * 实际鉴权委托给对应平台的 Provider。
 */
export class AuthService {
  constructor(private readonly deps: ServiceDeps) {}

  /** 列出所有平台的鉴权方式 */
  listPlatformAuthMethods(): { platform: Platform; methods: AuthMethodDetail[] }[] {
    return [...this.deps.providers.values()].map((p) => ({
      platform: p.platform,
      methods: p.authMethods(),
    }));
  }

  /** 指定平台的鉴权状态 */
  async authState(platform?: string): Promise<PlatformAuthState> {
    return resolveProvider(this.deps, platform).authState();
  }

  // ── 登录方式（platform 可选）──
  // 当前仅支持 Cookie 注入与二维码登录；password/sms/email 暂不开放。

  async loginByCookie(cookie: string, opts?: { platform?: string }): Promise<UserProfile> {
    return resolveProvider(this.deps, opts?.platform).loginByCookie(cookie);
  }

  // ── 二维码登录（平台相关）──
  async qrcodeStart(platform?: string): Promise<QrcodeSession> {
    return resolveProvider(this.deps, platform).qrcodeStart();
  }

  async qrcodePoll(unikey: string, platform?: string): Promise<QrcodePollResult> {
    return resolveProvider(this.deps, platform).qrcodePoll(unikey);
  }

  // ── 会话管理 ──

  async logout(platform?: string): Promise<LogoutResult | void> {
    return resolveProvider(this.deps, platform).logout();
  }

  async profile(platform?: string): Promise<UserProfile | null> {
    return resolveProvider(this.deps, platform).profile();
  }

  exportSession(platform?: string): Session | null {
    return resolveProvider(this.deps, platform).exportSession();
  }

  restoreSession(session: Session, platform?: string): void {
    resolveProvider(this.deps, platform).restoreSession(session);
  }
}
