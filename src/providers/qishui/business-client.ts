import { randomUUID } from 'node:crypto';
import { qishuiRequest } from 'qishui-sign/request';
import type { SearchRequest, SearchResult, SearchType } from '../../types/index.js';
import type { NativeQishuiRequester, NativeQishuiResponse } from './login-client.js';
import { mapQishuiSearch } from './mapper.js';

const UPSTREAM_SEARCH_TYPES: Record<SearchType, string> = {
  song: 'track',
  playlist: 'playlist',
  artist: 'artist',
  album: 'album',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function defaultRequester(args: Parameters<NativeQishuiRequester>[0]): Promise<NativeQishuiResponse> {
  const response = await qishuiRequest({ ...args, full: true });
  return {
    status: response.status,
    headers: response.headers,
    json: response.json as unknown,
    url: response.url,
  };
}

function hasActiveHeader(headers: Record<string, unknown>, name: string): boolean {
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name);
  if (!key) return false;
  const value = headers[key];
  if (value === undefined || value === null || value === false || value === '' || value === '0') return false;
  return !(Array.isArray(value) && value.length === 0);
}

export class QishuiBusinessError extends Error {
  readonly upstreamCode?: string | number;

  constructor(readonly code: string, message: string, upstreamCode?: string | number, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'QishuiBusinessError';
    this.upstreamCode = upstreamCode;
  }
}

export interface QishuiBusinessClientOptions {
  deviceId?: string;
  installId?: string;
  versionName?: string;
  versionCode?: string;
  timeout?: number;
  /** 每次请求时读取当前登录 Cookie；未登录时可省略 */
  cookieProvider?: () => string | undefined;
  /** 测试或自定义传输；默认使用 qishui-sign/request 的 qishuiRequest */
  request?: NativeQishuiRequester;
}

/** 汽水音乐业务接口客户端（qishui-sign 原生签名请求 + 响应校验）。 */
export class QishuiBusinessClient {
  readonly deviceId: string;
  readonly installId: string;
  readonly versionName: string;
  readonly versionCode: string;
  readonly timeout: number;
  private readonly cookieProvider?: () => string | undefined;
  private readonly requester: NativeQishuiRequester;

  constructor(options: QishuiBusinessClientOptions = {}) {
    this.deviceId = options.deviceId || '7000000000000001';
    this.installId = options.installId || this.deviceId;
    this.versionName = options.versionName || '4.0.0';
    this.versionCode = options.versionCode || '40000000';
    this.timeout = options.timeout ?? 12000;
    this.cookieProvider = options.cookieProvider;
    this.requester = options.request ?? defaultRequester;
  }

  /** 发起一条 Luna 业务请求并返回校验通过的对象（status_code === 0）。 */
  async call(
    path: string,
    options: { method?: 'GET' | 'POST'; query?: Record<string, unknown>; headers?: Record<string, string> } = {},
  ): Promise<Record<string, unknown>> {
    const cookie = this.cookieProvider?.() || '';
    const headers: Record<string, string> = {
      'x-luna-is-local-user': cookie ? '1' : '0',
      'x-luna-is-background-req': '0',
      'x-luna-background-type': 'foreground',
      ...options.headers,
    };

    let response: NativeQishuiResponse;
    try {
      response = await this.requester({
        path,
        method: options.method ?? 'GET',
        query: options.query ?? {},
        cookie: cookie || undefined,
        headers,
        deviceId: this.deviceId,
        options: {
          iid: this.installId,
          versionName: this.versionName,
          versionCode: this.versionCode,
          timeout: this.timeout,
        },
      });
    } catch (error) {
      throw new QishuiBusinessError('QISHUI_NETWORK', '汽水音乐请求失败', undefined, error);
    }

    if (!response || !Number.isInteger(response.status)) {
      throw new QishuiBusinessError('QISHUI_BAD_RESPONSE', '汽水音乐响应不完整');
    }
    if (response.status < 200 || response.status >= 300) {
      throw new QishuiBusinessError('QISHUI_HTTP_STATUS', `汽水音乐 HTTP ${response.status}`, response.status);
    }
    if (hasActiveHeader(response.headers, 'bdturing-verify')
      || hasActiveHeader(response.headers, 'x-tt-verify-passport-decision')) {
      throw new QishuiBusinessError('QISHUI_VERIFICATION_REQUIRED', '汽水音乐要求完成风控验证');
    }
    if (!isRecord(response.json)) {
      throw new QishuiBusinessError('QISHUI_BAD_RESPONSE', '汽水音乐响应不是 JSON 对象');
    }
    const statusCode = response.json.status_code;
    // 实测搜索成功响应只有 status_info / result_groups / extra，并不总带 status_code；
    // 仅在字段存在且非 0 时按业务错误处理。
    if (statusCode !== undefined && statusCode !== null && statusCode !== 0 && statusCode !== '0') {
      throw new QishuiBusinessError(
        'QISHUI_UPSTREAM_STATUS',
        '汽水音乐返回业务错误',
        typeof statusCode === 'string' || typeof statusCode === 'number' ? statusCode : undefined,
      );
    }
    return response.json;
  }

  async search(req: SearchRequest & { type: SearchType }): Promise<SearchResult> {
    const keyword = req.keyword.trim();
    if (!keyword) throw new QishuiBusinessError('QISHUI_KEYWORD_EMPTY', '搜索关键词为空');
    const page = Number.isInteger(req.page) && (req.page ?? 0) > 0 ? req.page! : 1;
    const pageSize = Number.isInteger(req.pageSize) && (req.pageSize ?? 0) > 0 ? req.pageSize! : 30;
    const searchId = req.searchId?.trim() || randomUUID();
    let cursor = req.cursor ?? '0';
    const upstreamType = UPSTREAM_SEARCH_TYPES[req.type];
    // 调用方已经给出 cursor 时只请求这一页；否则从首页游标依次推进到 page。
    const hops = req.cursor !== undefined ? 1 : page;

    for (let hop = 1; hop <= hops; hop++) {
      const raw = await this.call(`/luna/pc/search/${upstreamType}`, {
        method: 'GET',
        query: {
          q: keyword,
          cursor,
          search_id: searchId,
          search_method: 'input',
          debug_params: '',
          from_search_id: '',
          search_scene: '',
        },
      });
      if (!Array.isArray(raw.result_groups)) {
        throw new QishuiBusinessError('QISHUI_BAD_RESPONSE', '汽水音乐搜索响应缺少 result_groups');
      }
      const mapped = mapQishuiSearch(raw, req.type, { page, pageSize, searchId });
      if (hop === hops) return mapped;
      if (!mapped.hasMore || !mapped.nextCursor) {
        return { items: [], total: 0, page, pageSize, hasMore: false, searchId };
      }
      cursor = mapped.nextCursor;
    }
    return { items: [], total: 0, page, pageSize, hasMore: false, searchId };
  }
}
