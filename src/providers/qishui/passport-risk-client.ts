import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { IncomingHttpHeaders } from 'node:http';
import { request as httpsRequest } from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';
import { JSDOM, VirtualConsole } from 'jsdom';

const PAGE_URL = 'http://127.0.0.1:12345/';
const PASS_RESPONSE = '{"data":{"status":"new","riskIntercept":true}}';
const STOPPED = 'Web risk worker closed';

export const DEFAULT_RENDERER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'SodaMusic/4.0.0 Chrome/136.0.7103.59 Electron/36.4.0-rs.35.release.main.0 ' +
  'TTElectron/36.4.0-rs.35.release.main.0 Safari/537.36';

export interface PassportCallOptions {
  token?: string;
  next?: string;
  cookie?: string;
}

export interface PassportCallResponse {
  status: number;
  headers: IncomingHttpHeaders;
  text: string;
  json?: unknown;
  url: string;
}

export interface PassportTransport {
  passportCall(endpoint: string, options?: PassportCallOptions): Promise<PassportCallResponse>;
  close?(): Promise<void>;
}

export interface PassportRiskClientOptions {
  deviceId: string;
  installId?: string;
  versionName?: string;
  timeout?: number;
  userAgent?: string;
}

export class RiskClientError extends Error {
  constructor(message: string, readonly code: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'RiskClientError';
  }
}

interface CapturedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  postData: string | null;
}

interface RiskFetchResponse {
  ok: boolean;
  status: number;
  statusText: string;
  url: string;
  headers: { get: () => null; forEach: () => void };
  text: () => Promise<string>;
  json: () => Promise<unknown>;
}

type RiskFetch = (
  input: string | URL | { url: string; method?: string; headers?: unknown; body?: unknown },
  init?: { method?: string; headers?: unknown; body?: unknown },
) => Promise<RiskFetchResponse>;

interface RiskWindow {
  fetch: RiskFetch;
  eval: (code: string) => unknown;
  HTMLCanvasElement: { prototype: { getContext: () => null } };
  navigator: Record<string, unknown>;
  _SdkGlueInit?: (options: unknown) => void;
  bdms?: { init?: unknown };
  close?: () => void;
}

function lowerCaseHeaders(headers: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headers || typeof headers !== 'object') return result;

  const collection = headers as { forEach?: unknown; get?: unknown };
  if (typeof collection.forEach === 'function' && typeof collection.get === 'function') {
    (collection.forEach as (callback: (value: unknown, key: unknown) => void) => void)((value, key) => {
      result[String(key).toLowerCase()] = String(value);
    });
    return result;
  }

  const entries: Array<[unknown, unknown]> = Array.isArray(headers)
    ? (headers as Array<[unknown, unknown]>)
    : Object.entries(headers as Record<string, unknown>);
  for (const [key, value] of entries) {
    if (value !== undefined && value !== null) result[String(key).toLowerCase()] = String(value);
  }
  return result;
}

function requestSnapshot(input: Parameters<RiskFetch>[0], init: Parameters<RiskFetch>[1] = {}): CapturedRequest {
  const requestLike = typeof input === 'string' || input instanceof URL ? null : input;
  const url = requestLike ? requestLike.url : String(input);
  const method = init.method || requestLike?.method || 'GET';
  const headers = lowerCaseHeaders(init.headers === undefined ? requestLike?.headers : init.headers);
  const body = init.body === undefined ? requestLike?.body : init.body;
  let bodyBuffer: Buffer | null = null;
  if (body !== undefined && body !== null) {
    if (typeof body === 'string') bodyBuffer = Buffer.from(body, 'utf8');
    else if (ArrayBuffer.isView(body)) bodyBuffer = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
    else bodyBuffer = Buffer.from(String(body), 'utf8');
  }
  const postData = bodyBuffer === null ? null : bodyBuffer.toString('utf8');
  return { url: new URL(url, PAGE_URL).href, method: String(method).toUpperCase(), headers, postData };
}

function resolveVendorDir(): string {
  const candidates = [
    fileURLToPath(new URL('./vendor/web-risk/', import.meta.url)),
    fileURLToPath(new URL('./web-risk/', import.meta.url)),
    path.resolve(process.cwd(), 'src/providers/qishui/vendor/web-risk'),
    path.resolve(process.cwd(), 'dist/web-risk'),
    path.resolve(process.cwd(), 'dist/vendor/web-risk'),
  ];
  const found = candidates.find(
    (candidate) =>
      existsSync(path.join(candidate, 'sdk-glue-1.0.0.36.js')) &&
      existsSync(path.join(candidate, 'bdms-1.0.0.41.js')),
  );
  if (!found) throw new RiskClientError('未找到 web risk SDK 资源', 'WEB_RISK_SDK_MISSING');
  return found;
}

/**
 * 在 Node 进程内用 jsdom 执行汽水公开的 web SDK，捕获 SDK 追加 a_bogus 后的最终请求，
 * 再由 Node https 重放。全程不启动 Chrome/Edge，不创建浏览器配置目录，不开放 CDP 端口。
 */
export class PassportRiskClient implements PassportTransport {
  readonly deviceId: string;
  readonly installId: string;
  readonly aid = '386088';
  readonly versionName: string;
  readonly timeout: number;
  readonly ua: string;

  private window: RiskWindow | null = null;
  private dom: JSDOM | null = null;
  private starting: Promise<this> | null = null;
  private waiter: {
    resolve: (snapshot: CapturedRequest) => void;
    reject: (error: Error) => void;
    timer: NodeJS.Timeout;
  } | null = null;
  private sequence: Promise<unknown> = Promise.resolve();

  constructor(options: PassportRiskClientOptions) {
    if (!/^\d{13,19}$/.test(options.deviceId)) {
      throw new RiskClientError('deviceId 应为 13–19 位纯数字', 'WEB_RISK_BAD_DEVICE_ID');
    }
    this.deviceId = options.deviceId;
    this.installId = options.installId || options.deviceId;
    this.versionName = options.versionName || '4.0.0';
    this.timeout = options.timeout ?? 20000;
    this.ua = options.userAgent || process.env.SODA_RENDERER_UA || DEFAULT_RENDERER_UA;
  }

  /** 与 4.0.0 渲染器抓包一致的通用参数；a_bogus 稍后由本地 SDK 追加。 */
  params(): Record<string, string> {
    return {
      passport_jssdk_version: '2.4.13',
      passport_jssdk_type: 'normal',
      is_from_ttaccountsdk: '1',
      aid: this.aid,
      language: 'zh',
      next: 'https://api.qishui.com',
      need_logo: 'false',
      need_short_url: 'false',
      is_new_login: '1',
      account_sdk_source: 'web',
      p_js_v: '2.4.13',
      p_js_t: 'pro',
      p_zt: '3.3.5',
      p_ver: '1.0.29',
      request_host: 'app://resources',
      p_bd: '1.0.0.41',
      biz_trace_id: randomBytes(4).toString('hex'),
      is_from_iesaccountsaas: '1',
      device_id: this.deviceId,
      install_id: this.installId,
      did: this.deviceId,
      iid: this.installId,
      device_platform: 'PC',
      version_code: this.versionName,
    };
  }

  async start(): Promise<this> {
    if (this.window) return this;
    if (this.starting) return this.starting;
    this.starting = this.startInternal().finally(() => {
      this.starting = null;
    });
    return this.starting;
  }

  private async startInternal(): Promise<this> {
    const vendorDir = resolveVendorDir();
    const [glue, bdms] = await Promise.all([
      readFile(path.join(vendorDir, 'sdk-glue-1.0.0.36.js'), 'utf8'),
      readFile(path.join(vendorDir, 'bdms-1.0.0.41.js'), 'utf8'),
    ]);
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('jsdomError', () => {
      // jsdom 没有 canvas 后端；SDK 会处理空的 2D context。
    });
    const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
      url: PAGE_URL,
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      userAgent: this.ua,
      virtualConsole,
    });
    const window = dom.window as unknown as RiskWindow;
    try {
      window.HTMLCanvasElement.prototype.getContext = () => null;
      const navigatorValues: Record<string, unknown> = {
        userAgent: this.ua,
        appVersion: this.ua.replace(/^Mozilla\//, ''),
        appName: 'Netscape',
        platform: 'Win32',
        vendor: 'Google Inc.',
        language: 'zh-CN',
        languages: ['zh-CN', 'zh'],
      };
      for (const [key, value] of Object.entries(navigatorValues)) {
        Object.defineProperty(window.navigator, key, { configurable: true, enumerable: true, get: () => value });
      }

      // SDK 通过这个 fetch 提交改写后的请求；这里只捕获快照并返回本地占位响应，不真正发网。
      window.fetch = (input, init) => {
        const snapshot = requestSnapshot(input, init);
        if (this.waiter) {
          const waiter = this.waiter;
          this.waiter = null;
          clearTimeout(waiter.timer);
          waiter.resolve(snapshot);
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: 'OK',
          url: snapshot.url,
          headers: { get: () => null, forEach: () => {} },
          text: async () => PASS_RESPONSE,
          json: async () => JSON.parse(PASS_RESPONSE) as unknown,
        });
      };

      window.eval(glue);
      window.eval(bdms);
      if (typeof window._SdkGlueInit !== 'function' || typeof window.bdms?.init !== 'function') {
        throw new RiskClientError('web risk SDK failed to load in jsdom', 'WEB_RISK_SDK_START');
      }
      window._SdkGlueInit({
        self: { aid: 386088, pageId: 24554 },
        bdms: { aid: 386088, paths: ['/passport'] },
      });
      this.window = window;
      this.dom = dom;
      return this;
    } catch (error) {
      try {
        window.close?.();
      } catch {
        // 窗口已关闭
      }
      if (error instanceof RiskClientError) throw error;
      throw new RiskClientError(
        `web risk SDK failed in jsdom: ${error instanceof Error ? error.message : String(error)}`,
        'WEB_RISK_SDK_START',
        error,
      );
    }
  }

  private generate(payload: { url: string; method: string; headers: Record<string, string> }): Promise<CapturedRequest> {
    if (!this.window) return Promise.reject(new RiskClientError('Web risk worker is not running', 'WEB_RISK_STOPPED'));
    if (this.waiter) return Promise.reject(new RiskClientError('Web risk worker is busy', 'WEB_RISK_BUSY'));

    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, timer: setTimeout(() => undefined, 0) };
      clearTimeout(waiter.timer);
      waiter.timer = setTimeout(() => {
        if (this.waiter === waiter) this.waiter = null;
        reject(new RiskClientError('等待 web 风险参数超时', 'WEB_RISK_TIMEOUT'));
      }, this.timeout);
      this.waiter = waiter;
      let request: Promise<RiskFetchResponse>;
      try {
        request = this.window!.fetch(payload.url, { method: payload.method, headers: payload.headers });
      } catch (error) {
        request = Promise.reject(error);
      }
      Promise.resolve(request).catch((error: unknown) => {
        if (this.waiter !== waiter) return;
        this.waiter = null;
        clearTimeout(waiter.timer);
        reject(
          new RiskClientError(
            `web risk SDK request failed: ${error instanceof Error ? error.message : String(error)}`,
            'WEB_RISK_EVALUATE',
            error,
          ),
        );
      });
    });
  }

  /** 构造 web passport 最终请求 URL；a_bogus 在 generate 阶段由本地 SDK 追加。 */
  buildPassportUrl(endpoint: string, options: PassportCallOptions = {}): URL {
    if (!['/passport/web/get_qrcode/', '/passport/web/check_qrconnect/', '/passport/web/logout/'].includes(endpoint)) {
      throw new RiskClientError('Unsupported passport route', 'WEB_RISK_ROUTE');
    }
    const url = new URL(endpoint, 'https://api.qishui.com/');
    for (const [key, value] of Object.entries(this.params())) url.searchParams.set(key, value);

    if (endpoint === '/passport/web/check_qrconnect/') {
      if (typeof options.token !== 'string' || !options.token) {
        throw new RiskClientError('Missing QR token', 'WEB_RISK_QR_TOKEN');
      }
      const pollParams: Record<string, string> = {
        need_logo: 'false',
        need_short_url: 'false',
        is_frontier: 'false',
        token: options.token,
        is_new_login: '1',
        next: options.next || 'https://api.qishui.com',
      };
      for (const [key, value] of Object.entries(pollParams)) url.searchParams.set(key, value);
    }
    if (endpoint === '/passport/web/logout/') {
      // RendererService.callLoginSdkLogout：web passport 注销，关闭重定向并指向官网。
      const logoutParams: Record<string, string> = {
        next: 'https://www.qishui.com',
        need_redirect: '0',
        is_from_ttaccountsdk: '1',
        account_sdk_source: 'web',
        passport_jssdk_version: '2.4.13',
      };
      for (const [key, value] of Object.entries(logoutParams)) url.searchParams.set(key, value);
    }
    return url;
  }

  passportCall(endpoint: string, options: PassportCallOptions = {}): Promise<PassportCallResponse> {
    const task = this.sequence.then(() => this.doPassportCall(endpoint, options));
    this.sequence = task.catch(() => undefined);
    return task;
  }

  private async doPassportCall(endpoint: string, options: PassportCallOptions): Promise<PassportCallResponse> {
    const url = this.buildPassportUrl(endpoint, options);
    await this.start();

    // 上游实测只接受 GET query；即使本地传了 POST/body，也统一转换成已经验证的请求形状。
    const wire = await this.generate({
      url: url.href,
      method: 'GET',
      headers: { Accept: 'application/json, text/javascript' },
    });
    return this.replay(wire, options.cookie || '');
  }

  private replay(wire: CapturedRequest, cookie: string): Promise<PassportCallResponse> {
    return new Promise((resolve, reject) => {
      const headers: Record<string, string | number> = {
        'User-Agent': this.ua,
        Accept: 'application/json, text/javascript',
        'Accept-Encoding': 'identity',
      };
      if (wire.postData !== null) {
        headers['Content-Type'] = wire.headers['content-type'] || 'application/json';
        headers['Content-Length'] = Buffer.byteLength(wire.postData);
      }
      if (cookie) {
        headers.Cookie = cookie;
        const csrf = /(?:^|;\s*)passport_csrf_token=([^;]+)/.exec(cookie)?.[1];
        if (csrf) headers['x-tt-passport-csrf-token'] = csrf;
      }

      let outgoing: ReturnType<typeof httpsRequest>;
      try {
        outgoing = httpsRequest(wire.url, { method: wire.method, headers, timeout: this.timeout }, (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => {
            let body = Buffer.concat(chunks);
            try {
              const encoding = String(response.headers['content-encoding'] || '').toLowerCase();
              if (encoding.includes('gzip')) body = gunzipSync(body);
              else if (encoding.includes('deflate')) body = inflateSync(body);
              else if (encoding.includes('br')) body = brotliDecompressSync(body);
            } catch {
              // 解压失败时保留原文，交由 JSON 解析阶段报错。
            }
            const text = body.toString('utf8');
            let json: unknown;
            try {
              json = JSON.parse(text) as unknown;
            } catch {
              json = undefined;
            }
            resolve({
              status: response.statusCode ?? 502,
              headers: response.headers,
              text,
              ...(json === undefined ? {} : { json }),
              url: wire.url,
            });
          });
        });
      } catch (error) {
        reject(new RiskClientError('passport request failed', 'QISHUI_NETWORK', error));
        return;
      }
      outgoing.on('timeout', () => {
        outgoing.destroy(new RiskClientError('passport request timed out', 'WEB_RISK_HTTP_TIMEOUT'));
      });
      outgoing.on('error', (error) => {
        reject(error instanceof RiskClientError ? error : new RiskClientError('passport request failed', 'QISHUI_NETWORK', error));
      });
      if (wire.postData !== null) outgoing.write(wire.postData);
      outgoing.end();
    });
  }

  async close(): Promise<void> {
    const waiter = this.waiter;
    this.waiter = null;
    if (waiter) {
      clearTimeout(waiter.timer);
      waiter.reject(new RiskClientError(STOPPED, 'WEB_RISK_STOPPED'));
    }
    const window = this.window;
    this.window = null;
    this.dom = null;
    try {
      window?.close?.();
    } catch {
      // 已关闭
    }
  }
}
