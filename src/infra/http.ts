import type { HttpClient, HttpClientOptions, HttpRequestOptions, HttpResponse } from './http-types.js';

export type { HttpClient, HttpClientOptions, HttpRequestOptions, HttpResponse } from './http-types.js';

const DEFAULT_UAS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
];

/**
 * HttpClient 骨架实现：仅保留结构，请求逻辑 TODO。
 * 后续接入 undici：超时（AbortSignal）、指数退避重试、代理（ProxyAgent）、UA 轮换、cookie 合并。
 */
export function createHttpClient(options: HttpClientOptions = {}): HttpClient {
  const userAgents = options.userAgents?.length ? options.userAgents : DEFAULT_UAS;
  let uaIndex = 0;

  const nextUA = (): string => {
    const ua = userAgents[uaIndex % userAgents.length] ?? DEFAULT_UAS[0]!;
    uaIndex += 1;
    return ua;
  };

  return {
    async request<T>(_path: string, _opts?: HttpRequestOptions): Promise<HttpResponse<T>> {
      // TODO: 接入 undici 实现真实请求
      void nextUA;
      void options;
      throw new Error('Not implemented: HttpClient.request');
    },
  };
}
