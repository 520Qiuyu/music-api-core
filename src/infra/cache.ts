import { LRUCache } from 'lru-cache';

/** 缓存抽象：默认内存 LRU，可替换为 Redis 实现 */
export interface CacheProvider {
  get<T = unknown>(key: string): T | undefined;
  set(key: string, value: unknown, ttlSeconds?: number): void;
  delete(key: string): void;
  clear(): void;
}

export interface MemoryCacheOptions {
  /** 默认 TTL（秒） */
  ttl: number;
  /** 最大条目数 */
  max: number;
}

interface Box {
  value: unknown;
}

/** 内存 LRU 缓存实现 */
export function createMemoryCache(options: MemoryCacheOptions): CacheProvider {
  // lru-cache 的值约束为 {}，这里以 Box 包一层，接口层仍暴露任意值
  const cache = new LRUCache<string, Box>({
    max: options.max,
    ttl: options.ttl * 1000,
  });

  return {
    get<T = unknown>(key: string): T | undefined {
      return cache.get(key)?.value as T | undefined;
    },
    set(key: string, value: unknown, ttlSeconds?: number): void {
      cache.set(key, { value }, { ttl: ttlSeconds !== undefined ? ttlSeconds * 1000 : undefined });
    },
    delete(key: string): void {
      cache.delete(key);
    },
    clear(): void {
      cache.clear();
    },
  };
}

/** 构造缓存 key */
export function cacheKey(...parts: (string | number)[]): string {
  return parts.join(':');
}
