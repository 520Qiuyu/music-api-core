/** 上游响应的 Set-Cookie 头（Node 或 qishui-sign 的响应都可直接传入） */
export type CookieResponseHeaders = Record<string, unknown>;

interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  maxAge?: number;
  expires?: number;
  secure?: boolean;
}

/**
 * 汽水登录流程专用的轻量 Cookie 罐。
 *
 * 只服务于 api.qishui.com 这一个 origin，保存取码、轮询、业务校验返回的 Cookie。
 * 它不读取系统浏览器或 Electron 的 Cookie 存储。
 */
export class CookieJar {
  readonly origin: URL;
  private readonly cookies = new Map<string, StoredCookie>();
  private readonly deadlines = new WeakMap<StoredCookie, number>();

  constructor(
    base = 'https://api.qishui.com/',
    private readonly clock: () => number = Date.now,
  ) {
    this.origin = new URL(base);
  }

  private expired(cookie: StoredCookie, now: number): boolean {
    if (cookie.maxAge !== undefined) return (this.deadlines.get(cookie) ?? 0) <= now;
    return cookie.expires !== undefined && cookie.expires <= now;
  }

  addResponse(headers: CookieResponseHeaders | undefined): void {
    const raw = headers?.['set-cookie'];
    if (!raw) return;
    const now = this.clock();
    const host = this.origin.hostname;

    for (const line of Array.isArray(raw) ? raw : [raw]) {
      if (typeof line !== 'string') continue;
      const parts = line.split(';');
      const first = parts[0] ?? '';
      const cut = first.indexOf('=');
      if (cut < 1) continue;

      const cookie: StoredCookie = {
        name: first.slice(0, cut).trim(),
        value: first.slice(cut + 1).trim(),
        domain: '',
        path: '/',
      };
      for (const attr of parts.slice(1)) {
        const pos = attr.indexOf('=');
        const key = (pos < 0 ? attr : attr.slice(0, pos)).trim().toLowerCase();
        const value = pos < 0 ? '' : attr.slice(pos + 1).trim();
        if (key === 'domain' && value) cookie.domain = value.replace(/^\./, '').toLowerCase();
        else if (key === 'path' && value) cookie.path = value;
        else if (key === 'max-age' && /^-?\d+$/.test(value)) cookie.maxAge = Number(value);
        else if (key === 'expires' && Number.isFinite(Date.parse(value))) cookie.expires = Date.parse(value);
        else if (key === 'secure') cookie.secure = true;
      }
      if (!cookie.name) continue;
      if (cookie.domain && cookie.domain !== host && !host.endsWith(`.${cookie.domain}`)) continue;
      if (cookie.secure && this.origin.protocol !== 'https:') continue;
      if (cookie.maxAge !== undefined) this.deadlines.set(cookie, now + cookie.maxAge * 1000);

      const key = JSON.stringify([cookie.name, cookie.domain, cookie.path]);
      if (this.expired(cookie, now)) this.cookies.delete(key);
      else this.cookies.set(key, cookie);
    }
  }

  /** 导出当前仍有效的 Cookie 快照。 */
  snapshot(): StoredCookie[] {
    const now = this.clock();
    const out: StoredCookie[] = [];
    for (const cookie of this.cookies.values()) {
      if (!this.expired(cookie, now)) {
        const item: StoredCookie = {
          name: cookie.name,
          value: cookie.value,
          domain: cookie.domain,
          path: cookie.path,
        };
        if (cookie.maxAge !== undefined) item.maxAge = cookie.maxAge;
        if (cookie.expires !== undefined) item.expires = cookie.expires;
        out.push(item);
      }
    }
    return out;
  }

  header(): string {
    return this.snapshot().map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
  }

  has(name: string): boolean {
    return this.snapshot().some((cookie) => cookie.name === name);
  }

  /** 从 Cookie 请求头恢复会话。只接受 name=value 对，不读取其他来源。 */
  loadHeader(header: string): void {
    this.clear();
    for (const part of header.split(';')) {
      const cut = part.indexOf('=');
      if (cut < 1) continue;
      const name = part.slice(0, cut).trim();
      const value = part.slice(cut + 1).trim();
      if (!name || !value || /[\r\n;]/.test(name + value)) continue;
      const cookie: StoredCookie = { name, value, domain: '', path: '/' };
      this.cookies.set(JSON.stringify([cookie.name, cookie.domain, cookie.path]), cookie);
    }
  }

  clear(): void {
    this.cookies.clear();
  }
}
