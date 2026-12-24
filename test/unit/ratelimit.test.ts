import { describe, it, expect } from 'vitest';
import { createRateLimiter } from '../../src/infra/ratelimit.js';

describe('RateLimiter', () => {
  it('令牌桶允许突发到容量后拒绝', () => {
    const limiter = createRateLimiter({ ratePerMinute: 60, burst: 3 });
    expect(limiter.tryConsume('ip1')).toBe(true);
    expect(limiter.tryConsume('ip1')).toBe(true);
    expect(limiter.tryConsume('ip1')).toBe(true);
    expect(limiter.tryConsume('ip1')).toBe(false);
    // 不同 key 互不影响
    expect(limiter.tryConsume('ip2')).toBe(true);
  });
});
