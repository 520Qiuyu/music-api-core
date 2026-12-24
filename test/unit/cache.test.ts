import { describe, it, expect } from 'vitest';
import { createMemoryCache, cacheKey } from '../../src/infra/cache.js';

describe('MemoryCache', () => {
  it('set/get/delete/clear', () => {
    const cache = createMemoryCache({ ttl: 60, max: 100 });
    cache.set('a', 1);
    expect(cache.get('a')).toBe(1);
    cache.delete('a');
    expect(cache.get('a')).toBeUndefined();
    cache.set('b', 2);
    cache.clear();
    expect(cache.get('b')).toBeUndefined();
  });

  it('cacheKey 拼接', () => {
    expect(cacheKey('song', 123, 'url')).toBe('song:123:url');
  });
});
