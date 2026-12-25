import { createHash, randomBytes } from 'node:crypto';
import { imageSync } from 'qr-image';
import { qishuiRequest, type QishuiFullResponse, type QishuiRequestArgs } from 'qishui-sign/request';
import type {
  LogoutResult,
  Platform,
  QrcodePollResult,
  QrcodeSession,
  Session,
  UserProfile,
} from '../../types/index.js';
import type { DataStore } from '../../infra/store.js';
import { CookieJar, type CookieResponseHeaders } from './cookie-jar.js';
import {
  PassportRiskClient,
  type PassportCallOptions,
  type PassportCallResponse,
  type PassportTransport,
} from './passport-risk-client.js';

const ORIGIN = 'https://api.qishui.com/';
const QR_LIFETIME_MS = 5 * 60 * 1000;
const SESSION_LIFETIME_MS = 24 * 60 * 60 * 1000;
/** 旧版单会话键：启动时自动迁移到多会话集合 */
export const QISHUI_SESSION_KEY = 'auth.qishui.session';
/** 同平台多账号会话集合 */
export const QISHUI_SESSIONS_KEY = 'auth.qishui.sessions';
/** 当前激活账号 ID；显式 null 表示已登出且不自动激活其它账号 */
export const QISHUI_ACTIVE_KEY = 'auth.qishui.active';

export interface StoredQishuiSession extends Session {
  accountId: string;
  cookie: string;
  expiresAt: number;
  profile: UserProfile;
  updatedAt: number;
}

export interface NativeQishuiResponse {
  status: number;
  headers: CookieResponseHeaders;
  json: unknown;
  url: string;
}

export type NativeQishuiRequester = (args: QishuiRequestArgs) => Promise<NativeQishuiResponse>;

async function defaultNativeRequester(args: QishuiRequestArgs): Promise<NativeQishuiResponse> {
  const response: QishuiFullResponse = await qishuiRequest({ ...args, full: true });
  return {
    status: response.status,
    headers: response.headers,
    json: response.json as unknown,
    url: response.url,
  };
}

export interface QishuiLoginClientOptions {
  deviceId?: string;
  installId?: string;
  versionName?: string;
  versionCode?: string;
  timeout?: number;
  passport?: PassportTransport;
  nativeRequest?: NativeQishuiRequester;
  now?: () => number;
  scanUrl?: string;
  os?: string;
  computerName?: string;
  /** 全局 Store；用于跨请求、跨重启保存当前账号会话 */
  store?: DataStore;
}

export class QishuiLoginError extends Error {
  readonly upstreamCode?: string | number;

  constructor(readonly code: string, message: string, upstreamCode?: string | number, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'QishuiLoginError';
    this.upstreamCode = upstreamCode;
  }
}

type QrState = 'loading' | 'waiting' | 'scanned' | 'confirming' | 'confirmed' | 'expired';

interface QrAttempt {
  unikey: string;
  token: string;
  next: string;
  image: string | null;
  expiresAt: number;
  state: QrState;
  failures: number;
  pending?: Promise<QrcodePollResult>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function logoutFailureCode(error: unknown): string {
  if (isRecord(error) || error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code) return code;
  }
  return 'LOGOUT_UPSTREAM_FAILED';
}

function stringValue(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function toProfile(raw: Record<string, unknown>): UserProfile {
  const id = ['uid', 'user_id', 'userId', 'id', 'sec_uid', 'open_id']
    .map((key) => stringValue(raw[key]))
    .find(Boolean);
  const nickname = ['nickname', 'nick_name', 'name']
    .map((key) => stringValue(raw[key]))
    .find(Boolean);
  const avatarUrl = ['avatar_url', 'avatar_big', 'avatar_medium', 'avatar_thumb', 'avatarUrl']
    .map((key) => stringValue(raw[key]))
    .find((value) => value !== undefined && /^https?:\/\//i.test(value));
  const vipValue = raw.vip_type ?? raw.vipType;
  const profile: UserProfile = {
    id: id ?? 'qishui-user',
    nickname: (nickname ?? '汽水音乐用户').slice(0, 120),
    platform: 'qishui',
  };
  if (avatarUrl) profile.avatarUrl = avatarUrl;
  if (typeof vipValue === 'number' && Number.isFinite(vipValue)) profile.vipType = vipValue;
  return profile;
}

function isSessionShape(value: unknown): value is Session {
  return isRecord(value)
    && typeof value.cookie === 'string'
    && (value.expiresAt === undefined || typeof value.expiresAt === 'number')
    && (value.profile === undefined
      || (isRecord(value.profile)
        && typeof value.profile.id === 'string'
        && typeof value.profile.nickname === 'string'
        && value.profile.platform === 'qishui'));
}

function isStoredSession(value: unknown): value is StoredQishuiSession {
  return isSessionShape(value)
    && isRecord(value)
    && typeof value.accountId === 'string'
    && value.accountId.length > 0
    && typeof value.updatedAt === 'number'
    && Number.isFinite(value.updatedAt)
    && typeof value.cookie === 'string'
    && typeof value.expiresAt === 'number'
    && isRecord(value.profile);
}

function parseExpiry(value: unknown, now: number): number {
  const numeric = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(numeric) || numeric <= 0) return now + QR_LIFETIME_MS;
  if (numeric > 1e12) return numeric;
  if (numeric > 1e9) return numeric * 1000;
  return now + numeric * 1000;
}

function isPassportBusinessError(payload: Record<string, unknown>, data: Record<string, unknown>): boolean {
  if (payload.message === 'error' || data.message === 'error') return true;
  for (const candidate of [payload.error_code, data.error_code]) {
    if (candidate === undefined || candidate === null) continue;
    if (candidate !== 0 && candidate !== '0') return true;
  }
  return false;
}

/**
 * 汽水音乐 PC 扫码登录。
 *
 * - 取码 / 轮询：PassportRiskClient（Node + jsdom 运行 web SDK，再以 Node https 重放）。
 * - 确认后的登录态校验：qishui-sign 的 qishuiRequest（X-Helios / X-Medusa）。
 * - Cookie 保存在本对象的 Cookie 罐，并可通过全局 Store 持久化为当前平台会话。
 * - 对外 unikey 是随机句柄，不复用上游二维码 token。
 */
export class QishuiLoginClient {
  readonly platform: Platform = 'qishui';
  readonly deviceId: string;
  readonly installId: string;
  readonly versionName: string;
  readonly versionCode: string;
  readonly timeout: number;
  readonly now: () => number;

  private readonly passport: PassportTransport;
  private readonly nativeRequest: NativeQishuiRequester;
  private readonly scanUrl: string;
  private readonly os: string;
  private readonly computerName?: string;
  private readonly store?: DataStore;
  private jar: CookieJar;
  private user: UserProfile | null = null;
  private sessionExpiresAt = 0;
  private storedSessions: StoredQishuiSession[] = [];
  private activeAccountId: string | null = null;
  private current: QrAttempt | null = null;
  private generation = 0;

  constructor(options: QishuiLoginClientOptions = {}) {
    this.deviceId = options.deviceId || '7000000000000001';
    this.installId = options.installId || this.deviceId;
    this.versionName = options.versionName || '4.0.0';
    this.versionCode = options.versionCode || '40000000';
    this.timeout = options.timeout ?? 12000;
    this.now = options.now ?? Date.now;
    this.scanUrl = options.scanUrl || 'https://bff-pc.qishui.com/light/invoke/scan_login';
    this.os = options.os || (process.platform === 'darwin' ? 'Mac' : 'Windows');
    this.computerName = options.computerName ?? process.env.COMPUTERNAME;
    this.jar = new CookieJar(ORIGIN, this.now);
    this.store = options.store;
    this.passport =
      options.passport ??
      new PassportRiskClient({
        deviceId: this.deviceId,
        installId: this.installId,
        versionName: this.versionName,
        timeout: Math.max(this.timeout, 20000),
      });
    this.nativeRequest = options.nativeRequest ?? defaultNativeRequester;
    this.loadStoredSessions();
  }

  private sessionJar(cookie: string): CookieJar | null {
    if (!cookie.trim()) return null;
    const jar = new CookieJar(ORIGIN, this.now);
    jar.loadHeader(cookie);
    return jar.has('sessionid') ? jar : null;
  }

  private accountIdFor(profile: UserProfile, cookie: string): string {
    if (profile.id && profile.id !== 'qishui-user') return profile.id;
    return 'cookie-' + createHash('sha256').update(cookie).digest('hex').slice(0, 16);
  }

  private toStoredSession(session: Session, updatedAt = this.now()): StoredQishuiSession | null {
    if (!isSessionShape(session) || typeof session.cookie !== 'string') return null;
    if (session.expiresAt !== undefined && session.expiresAt <= this.now()) return null;
    if (!this.sessionJar(session.cookie)) return null;
    const profile: UserProfile = session.profile && session.profile.platform === 'qishui'
      ? { ...session.profile }
      : { id: 'qishui-user', nickname: '汽水音乐用户', platform: 'qishui' };
    return {
      accountId: this.accountIdFor(profile, session.cookie),
      cookie: session.cookie,
      expiresAt: session.expiresAt ?? this.now() + SESSION_LIFETIME_MS,
      profile,
      updatedAt,
    };
  }

  private activateStoredSession(stored: StoredQishuiSession): void {
    const jar = this.sessionJar(stored.cookie);
    if (!jar) return;
    this.jar = jar;
    this.user = { ...stored.profile };
    this.sessionExpiresAt = stored.expiresAt;
    this.activeAccountId = stored.accountId;
    this.current = null;
    this.generation++;
  }

  private persistStoredSessions(): void {
    if (!this.store) return;
    this.store.setList<StoredQishuiSession>(
      QISHUI_SESSIONS_KEY,
      this.storedSessions.map((session) => ({ ...session, profile: { ...session.profile } })),
    );
    this.store.set(QISHUI_ACTIVE_KEY, this.activeAccountId);
  }

  private loadStoredSessions(): void {
    const store = this.store;
    if (!store) return;
    let dirty = false;
    const seen = new Set<string>();
    for (const raw of store.getList<unknown>(QISHUI_SESSIONS_KEY)) {
      if (!isStoredSession(raw) || raw.expiresAt <= this.now() || !this.sessionJar(raw.cookie) || seen.has(raw.accountId)) {
        dirty = true;
        continue;
      }
      seen.add(raw.accountId);
      this.storedSessions.push({ ...raw, profile: { ...raw.profile } });
    }

    const legacy = store.get<unknown>(QISHUI_SESSION_KEY);
    if (legacy !== undefined) {
      const migrated = isSessionShape(legacy) ? this.toStoredSession(legacy) : null;
      if (migrated && !seen.has(migrated.accountId)) {
        seen.add(migrated.accountId);
        this.storedSessions.push(migrated);
      }
      store.delete(QISHUI_SESSION_KEY);
      dirty = true;
    }
    this.storedSessions.sort((a, b) => b.updatedAt - a.updatedAt);

    const hasActiveKey = store.has(QISHUI_ACTIVE_KEY);
    const savedActive = hasActiveKey ? store.get<unknown>(QISHUI_ACTIVE_KEY) : undefined;
    let targetId: string | null = null;
    if (hasActiveKey) {
      if (typeof savedActive === 'string') targetId = savedActive;
      else if (savedActive !== null && savedActive !== undefined) dirty = true;
    } else if (this.storedSessions.length > 0) {
      targetId = this.storedSessions[0]!.accountId;
    }

    const active = targetId ? this.storedSessions.find((session) => session.accountId === targetId) : undefined;
    if (active) this.activateStoredSession(active);
    else if (hasActiveKey && savedActive !== null && savedActive !== undefined) dirty = true;
    if (dirty || (!hasActiveKey && this.storedSessions.length > 0)) this.persistStoredSessions();
  }

  /** 列出持久化的同平台账号会话副本（按最近登录排序）。 */
  listStoredSessions(): StoredQishuiSession[] {
    return this.storedSessions
      .filter((session) => session.expiresAt > this.now() && this.sessionJar(session.cookie))
      .map((session) => ({ ...session, profile: { ...session.profile } }));
  }

  /**
   * 获取业务请求使用的 Cookie。
   * 当前默认取 Store 会话集合中排在第一位的账号；后续账号选择/轮换逻辑统一改这里。
   */
  getCookie(): string | undefined {
    const stored = this.listStoredSessions()[0];
    if (stored?.cookie) return stored.cookie;
    return this.exportSession()?.cookie;
  }

  /** 激活已保存的另一个账号，不发起二维码或 Cookie 登录请求。 */
  switchSession(accountId: string): Session | null {
    const stored = this.storedSessions.find((session) => session.accountId === accountId);
    if (!stored || stored.expiresAt <= this.now() || !this.sessionJar(stored.cookie)) {
      this.storedSessions = this.storedSessions.filter((session) => session.accountId !== accountId);
      if (this.activeAccountId === accountId) this.activeAccountId = null;
      this.persistStoredSessions();
      return null;
    }
    const updated: StoredQishuiSession = { ...stored, updatedAt: this.now() };
    this.storedSessions = [updated, ...this.storedSessions.filter((session) => session.accountId !== accountId)];
    this.activateStoredSession(updated);
    this.persistStoredSessions();
    return this.exportSession();
  }

  private unwrapPassportResponse(response: PassportCallResponse): Record<string, unknown> {
    if (!response || !Number.isInteger(response.status)) {
      throw new QishuiLoginError('QISHUI_BAD_RESPONSE', '上游响应不完整');
    }
    if (response.status < 200 || response.status >= 300) {
      throw new QishuiLoginError('QISHUI_HTTP_STATUS', `上游 HTTP ${response.status}`, response.status);
    }
    let origin = '';
    try {
      origin = new URL(response.url).origin;
    } catch {
      // 下方按路由不匹配处理
    }
    if (origin !== new URL(ORIGIN).origin) {
      throw new QishuiLoginError('QR_ROUTE_MISMATCH', '上游响应地址异常');
    }
    // 取码、轮询和确认响应都可能下发 Cookie，必须写回同一会话的 Cookie 罐，
    // 否则扫码确认后拿不到 sessionid，业务登录态校验会失败。
    this.jar.addResponse(response.headers);
    const payload = response.json;
    if (!isRecord(payload)) {
      throw new QishuiLoginError('QISHUI_BAD_RESPONSE', '上游响应不是 JSON 对象');
    }
    const data = isRecord(payload.data) ? payload.data : payload;
    if (isPassportBusinessError(payload, data)) {
      const upstreamCode = payload.error_code ?? data.error_code;
      throw new QishuiLoginError(
        'QISHUI_BUSINESS_ERROR',
        '上游未接受登录请求',
        typeof upstreamCode === 'string' || typeof upstreamCode === 'number' ? upstreamCode : undefined,
      );
    }
    return data;
  }

  async qrcodeStart(): Promise<QrcodeSession> {
    const generation = ++this.generation;
    const attempt: QrAttempt = {
      unikey: randomBytes(18).toString('base64url'),
      token: '',
      next: '',
      image: null,
      expiresAt: this.now() + QR_LIFETIME_MS,
      state: 'loading',
      failures: 0,
    };
    this.current = attempt;

    try {
      const response = await this.passport.passportCall('/passport/web/get_qrcode/', {
        cookie: this.jar.header(),
      });
      if (generation !== this.generation) {
        throw new QishuiLoginError('QR_SUPERSEDED', '二维码请求已被新的请求替换');
      }
      const data = this.unwrapPassportResponse(response);
      const token = typeof data.token === 'string' ? data.token : '';
      const qrcodeIndexUrl = typeof data.qrcode_index_url === 'string' ? data.qrcode_index_url : '';
      if (!token || !qrcodeIndexUrl) {
        throw new QishuiLoginError('QR_RESPONSE_SHAPE', '上游二维码响应缺少 token 或跳转地址');
      }

      const landing = new URL(qrcodeIndexUrl);
      if (landing.protocol !== 'https:' || !/(?:^|\.)qishui\.com$/i.test(landing.hostname)) {
        throw new QishuiLoginError('QR_REDIRECT_ORIGIN', '上游二维码跳转地址不在汽水域名下');
      }
      const scan = new URL(this.scanUrl);
      scan.searchParams.set('token', landing.searchParams.get('token') || token);
      scan.searchParams.set('os', this.os);
      if (this.computerName) scan.searchParams.set('computer_name', this.computerName);

      const png = imageSync(scan.href.replaceAll('+', '%20'), { type: 'png', size: 7 });
      const buffer = Buffer.isBuffer(png) ? png : Buffer.from(png, 'utf8');
      const image = `data:image/png;base64,${buffer.toString('base64')}`;

      attempt.token = token;
      attempt.next = qrcodeIndexUrl;
      attempt.image = image;
      attempt.expiresAt = parseExpiry(data.expire_time, this.now());
      attempt.state = 'waiting';
      return { qrcode: image, imageUrl: image, unikey: attempt.unikey, expiresAt: attempt.expiresAt };
    } catch (error) {
      if (generation === this.generation) this.expire(attempt);
      throw error instanceof QishuiLoginError
        ? error
        : new QishuiLoginError('QR_START_FAILED', '获取二维码失败', undefined, error);
    }
  }

  private expire(attempt: QrAttempt): void {
    attempt.state = 'expired';
    attempt.token = '';
    attempt.image = null;
  }

  async qrcodePoll(unikey: string): Promise<QrcodePollResult> {
    const attempt = this.current;
    if (!attempt || attempt.unikey !== unikey || attempt.state === 'expired') {
      return { status: 'expired' };
    }
    if (attempt.state === 'confirmed') {
      return this.confirmedResult(attempt);
    }
    if (attempt.state === 'loading') return { status: 'waiting' };
    if (!attempt.token || this.now() >= attempt.expiresAt) {
      this.expire(attempt);
      return { status: 'expired' };
    }
    if (attempt.pending) return attempt.pending;

    const task = this.pollAttempt(attempt, this.generation);
    attempt.pending = task;
    try {
      return await task;
    } finally {
      if (attempt.pending === task) attempt.pending = undefined;
    }
  }

  private confirmedResult(attempt: QrAttempt): QrcodePollResult {
    const profile = this.user ? { ...this.user } : undefined;
    const session = this.exportSession();
    const result: QrcodePollResult = { status: attempt.state === 'confirmed' ? 'confirmed' : 'expired' };
    if (profile) result.profile = profile;
    if (session) result.session = session;
    if (session?.cookie) result.cookie = session.cookie;
    return result;
  }

  private async pollAttempt(attempt: QrAttempt, generation: number): Promise<QrcodePollResult> {
    let data: Record<string, unknown>;
    try {
      const options: PassportCallOptions = {
        token: attempt.token,
        next: attempt.next,
        cookie: this.jar.header(),
      };
      const response = await this.passport.passportCall('/passport/web/check_qrconnect/', options);
      if (generation !== this.generation || attempt.unikey !== this.current?.unikey) {
        return { status: 'expired' };
      }
      data = this.unwrapPassportResponse(response);
    } catch (error) {
      if (generation !== this.generation || attempt.unikey !== this.current?.unikey) {
        return { status: 'expired' };
      }
      attempt.failures++;
      if (attempt.failures >= 3) {
        this.expire(attempt);
        throw new QishuiLoginError('QR_POLL_FAILED', '连续三次未能取得扫码结果', undefined, error);
      }
      return { status: attempt.state === 'scanned' ? 'scanned' : 'waiting' };
    }

    const status = String(data.status ?? '').trim().toLowerCase();
    if (status === 'new' || status === '1') {
      attempt.failures = 0;
      attempt.state = 'waiting';
      return { status: 'waiting' };
    }
    if (status === 'scanned' || status === '2') {
      attempt.failures = 0;
      attempt.state = 'scanned';
      return { status: 'scanned' };
    }
    if (status === 'expired' || status === 'refused' || status === '4' || status === '5') {
      this.expire(attempt);
      return { status: 'expired' };
    }
    if (status === 'confirmed' || status === '3') {
      attempt.failures = 0;
      attempt.state = 'confirming';
      try {
        const profile = await this.fetchProfile(this.jar);
        if (generation !== this.generation || attempt.unikey !== this.current?.unikey) {
          return { status: 'expired' };
        }
        this.establishSession(profile);
        attempt.state = 'confirmed';
        attempt.token = '';
        attempt.image = null;
        await this.flushStore();
        return this.confirmedResult(attempt);
      } catch (error) {
        this.expire(attempt);
        throw error instanceof QishuiLoginError
          ? error
          : new QishuiLoginError('SESSION_REJECTED', '业务登录态校验失败', undefined, error);
      }
    }

    this.expire(attempt);
    throw new QishuiLoginError('QR_UNKNOWN_STATUS', '上游返回了未知的扫码状态', status);
  }

  /** 确认扫码后，用原生签名请求校验业务登录态并取得公开资料。 */
  private async fetchProfile(jar: CookieJar): Promise<UserProfile> {
    const identity = {
      'x-luna-is-local-user': '1',
      'x-luna-is-background-req': '0',
      'x-luna-background-type': 'foreground',
    };
    let response: NativeQishuiResponse;
    try {
      response = await this.nativeRequest({
        path: '/luna/pc/me',
        method: 'GET',
        query: { iid: '' },
        cookie: jar.header(),
        headers: identity,
        deviceId: this.deviceId,
        options: {
          iid: this.installId,
          versionName: this.versionName,
          versionCode: this.versionCode,
          timeout: this.timeout,
        },
      });
    } catch (error) {
      throw new QishuiLoginError('SESSION_REQUEST_FAILED', '业务登录态校验请求失败', undefined, error);
    }
    if (!response || !Number.isInteger(response.status)) {
      throw new QishuiLoginError('SESSION_BAD_RESPONSE', '业务登录态响应不完整');
    }
    if (response.status < 200 || response.status >= 300) {
      throw new QishuiLoginError('SESSION_REQUEST_FAILED', `业务登录态 HTTP ${response.status}`, response.status);
    }
    let origin = '';
    try {
      origin = new URL(response.url).origin;
    } catch {
      // 下方按路由不匹配处理
    }
    if (origin !== jar.origin.origin) {
      throw new QishuiLoginError('SESSION_ROUTE_MISMATCH', '业务登录态响应地址异常');
    }
    const data = response.json;
    if (!isRecord(data)) {
      throw new QishuiLoginError('SESSION_BAD_RESPONSE', '业务登录态响应不是 JSON 对象');
    }
    if (data.status_code !== 0 || !isRecord(data.my_info)) {
      const code = data.status_code;
      throw new QishuiLoginError(
        'SESSION_REJECTED',
        '上游未确认业务登录态',
        typeof code === 'string' || typeof code === 'number' ? code : undefined,
      );
    }
    jar.addResponse(response.headers);
    if (!jar.has('sessionid')) {
      throw new QishuiLoginError('SESSION_COOKIE_MISSING', '确认成功但未取得 sessionid');
    }
    return toProfile(data.my_info);
  }

  private establishSession(profile: UserProfile): void {
    this.user = { ...profile };
    this.sessionExpiresAt = this.now() + SESSION_LIFETIME_MS;
    const session = this.exportSession();
    if (!session || !session.cookie || !session.expiresAt) return;
    const accountId = this.accountIdFor(profile, session.cookie);
    const stored: StoredQishuiSession = {
      ...session,
      accountId,
      cookie: session.cookie,
      expiresAt: session.expiresAt,
      profile: { ...profile },
      updatedAt: this.now(),
    };
    this.activeAccountId = accountId;
    this.storedSessions = [stored, ...this.storedSessions.filter((item) => item.accountId !== accountId)];
    this.persistStoredSessions();
  }

  private async flushStore(): Promise<void> {
    if (!this.store) return;
    try {
      await this.store.flush();
    } catch {
      // 写盘失败时 Store 保留脏标记并等待定时重试；当前内存登录态仍可使用。
    }
  }

  async loginByCookie(cookie: string): Promise<UserProfile> {
    if (!cookie.trim()) throw new QishuiLoginError('COOKIE_EMPTY', 'Cookie 为空');
    const jar = new CookieJar(ORIGIN, this.now);
    jar.loadHeader(cookie);
    if (!jar.has('sessionid')) {
      throw new QishuiLoginError('COOKIE_MISSING_SESSION', 'Cookie 缺少 sessionid');
    }
    const profile = await this.fetchProfile(jar);
    this.jar = jar;
    this.establishSession(profile);
    this.current = null;
    this.generation++;
    await this.flushStore();
    return { ...profile };
  }

  profile(): UserProfile | null {
    if (!this.user) return null;
    if (this.now() >= this.sessionExpiresAt || !this.jar.has('sessionid')) {
      const expiredAccountId = this.activeAccountId;
      this.user = null;
      this.sessionExpiresAt = 0;
      this.activeAccountId = null;
      if (expiredAccountId) {
        this.storedSessions = this.storedSessions.filter((session) => session.accountId !== expiredAccountId);
      }
      this.persistStoredSessions();
      return null;
    }
    return { ...this.user };
  }

  exportSession(): Session | null {
    const profile = this.profile();
    if (!profile) return null;
    return {
      cookie: this.jar.header(),
      expiresAt: this.sessionExpiresAt,
      profile,
    };
  }

  restoreSession(session: Session, persist = true): void {
    const stored = this.toStoredSession(session);
    if (!stored) return;
    this.storedSessions = [stored, ...this.storedSessions.filter((item) => item.accountId !== stored.accountId)];
    this.activateStoredSession(stored);
    if (persist) {
      this.persistStoredSessions();
    }
  }

  private clearLocalState(): void {
    this.generation++;
    this.current = null;
    this.user = null;
    this.sessionExpiresAt = 0;
    this.activeAccountId = null;
    this.jar.clear();
  }

  /**
   * 与参考 demo 一致：先通过 web passport 通知上游注销当前会话，再无条件清除本地状态。
   * 上游注销失败不会阻止本地失效，而是通过返回值报告未确认原因。
   */
  async logout(): Promise<LogoutResult> {
    const cookie = this.jar.header();
    const accountId = this.activeAccountId;
    const result: LogoutResult = { attempted: Boolean(cookie), succeeded: false };
    if (cookie) {
      try {
        const response = await this.passport.passportCall('/passport/web/logout/', { cookie });
        this.unwrapPassportResponse(response);
        result.succeeded = true;
      } catch (error) {
        result.code = logoutFailureCode(error);
      }
    }
    this.clearLocalState();
    if (accountId) {
      this.storedSessions = this.storedSessions.filter((session) => session.accountId !== accountId);
    }
    this.persistStoredSessions();
    await this.flushStore();
    return result;
  }

  async close(): Promise<void> {
    // 关闭进程资源时只做本地清理，不额外触发上游网络请求。
    this.clearLocalState();
    await this.passport.close?.();
  }
}
