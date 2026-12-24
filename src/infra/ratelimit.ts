/** 令牌桶限流器 */
export interface RateLimiter {
  /** 尝试消费一个令牌；返回是否允许 */
  tryConsume(key: string): boolean;
  /** 当前 key 剩余令牌数（近似） */
  remaining(key: string): number;
}

export interface RateLimiterOptions {
  /** 每分钟允许的请求数 */
  ratePerMinute: number;
  /** 桶容量（突发上限），默认 = ratePerMinute */
  burst?: number;
}

interface Bucket {
  tokens: number;
  updatedAt: number;
}

/** 令牌桶限流实现（内存） */
export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const capacity = options.burst ?? options.ratePerMinute;
  const refillPerMs = options.ratePerMinute / 60000;
  const buckets = new Map<string, Bucket>();

  const refill = (bucket: Bucket, now: number): void => {
    const elapsed = now - bucket.updatedAt;
    if (elapsed > 0) {
      bucket.tokens = Math.min(capacity, bucket.tokens + elapsed * refillPerMs);
      bucket.updatedAt = now;
    }
  };

  return {
    tryConsume(key: string): boolean {
      const now = Date.now();
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { tokens: capacity, updatedAt: now };
        buckets.set(key, bucket);
      }
      refill(bucket, now);
      if (bucket.tokens >= 1) {
        bucket.tokens -= 1;
        return true;
      }
      return false;
    },
    remaining(key: string): number {
      const bucket = buckets.get(key);
      if (!bucket) return capacity;
      refill(bucket, Date.now());
      return Math.floor(bucket.tokens);
    },
  };
}
