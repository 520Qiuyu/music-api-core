/** HTTP 请求选项 */
export interface HttpRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  /** 查询参数 */
  query?: Record<string, string | number | boolean | undefined>;
  /** 请求体（表单或 JSON，由 headers 的 content-type 决定） */
  body?: string | Record<string, unknown>;
  /** 超时（毫秒） */
  timeout?: number;
  /** 重试次数（不含首次） */
  retries?: number;
  /** Cookie（追加到 Cookie 头） */
  cookie?: string;
}

/** HTTP 响应（泛型为解析后的 body） */
export interface HttpResponse<T = unknown> {
  status: number;
  headers: Record<string, string>;
  body: T;
}

export interface HttpClientOptions {
  baseUrl?: string;
  timeout?: number;
  retries?: number;
  proxy?: string;
  /** UA 轮换池 */
  userAgents?: string[];
  defaultHeaders?: Record<string, string>;
}

/**
 * HTTP 客户端：undici 封装，支持超时/重试/代理/UA 池/cookie。
 * 具体实现在 infra/http.ts（骨架阶段保留接口）。
 */
export interface HttpClient {
  request<T = unknown>(path: string, opts?: HttpRequestOptions): Promise<HttpResponse<T>>;
}
