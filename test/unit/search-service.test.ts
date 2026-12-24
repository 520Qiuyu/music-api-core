import { describe, expect, it, vi } from 'vitest';
import { createMemoryCache } from '../../src/infra/cache.js';
import { createLogger } from '../../src/infra/logger.js';
import { GlobalStore } from '../../src/infra/store.js';
import type { IProvider } from '../../src/providers/base.js';
import { SearchService } from '../../src/services/search.service.js';
import { ErrorCodes } from '../../src/errors/index.js';

function buildService() {
  const page = { items: [], total: 0, page: 1, pageSize: 30, hasMore: false };
  const methods = {
    search: vi.fn(async () => page),
    searchPlaylists: vi.fn(async () => page),
    searchArtists: vi.fn(async () => page),
    searchAlbums: vi.fn(async () => page),
  };
  const provider = {
    platform: 'qishui',
    ...methods,
  } as unknown as IProvider;
  const service = new SearchService({
    providers: new Map([['qishui', provider]]),
    defaultPlatform: 'qishui',
    cache: createMemoryCache({ ttl: 60, max: 20 }),
    store: new GlobalStore(),
    logger: createLogger('silent'),
  });
  return { service, methods };
}

describe('SearchService', () => {
  it('单一 search 入口按 type 分派到 Provider 对应方法', async () => {
    const { service, methods } = buildService();
    await service.search({ keyword: 'jay', type: 'song', platform: 'qishui' });
    await service.search({ keyword: 'jay', type: 'playlist', platform: 'qishui' });
    await service.search({ keyword: 'jay', type: 'artist', platform: 'qishui' });
    await service.search({ keyword: 'jay', type: 'album', platform: 'qishui' });
    expect(methods.search).toHaveBeenCalledTimes(1);
    expect(methods.searchPlaylists).toHaveBeenCalledTimes(1);
    expect(methods.searchArtists).toHaveBeenCalledTimes(1);
    expect(methods.searchAlbums).toHaveBeenCalledTimes(1);
  });

  it('相同请求命中缓存，不重复调用 Provider', async () => {
    const { service, methods } = buildService();
    const req = { keyword: 'jay', type: 'playlist' as const, platform: 'qishui' as const, page: 2, pageSize: 10 };
    const first = await service.search(req);
    const second = await service.search(req);
    expect(second).toBe(first);
    expect(methods.searchPlaylists).toHaveBeenCalledTimes(1);
    expect(methods.searchPlaylists).toHaveBeenCalledWith({
      keyword: 'jay', type: 'playlist', platform: 'qishui', page: 2, pageSize: 10,
    });
  });

  it('默认按歌曲搜索，并拒绝空关键词或非法分页参数', async () => {
    const { service, methods } = buildService();
    await service.search({ keyword: '  jay  ', platform: 'qishui' });
    expect(methods.search).toHaveBeenCalledWith({
      keyword: 'jay', type: 'song', platform: 'qishui', page: 1, pageSize: 30,
    });

    for (const req of [
      { keyword: '   ', type: 'song' as const },
      { keyword: 'jay', type: 'song' as const, page: 0 },
      { keyword: 'jay', type: 'song' as const, pageSize: 101 },
    ]) {
      await expect(service.search({ ...req, platform: 'qishui' }))
        .rejects.toMatchObject({ code: ErrorCodes.BAD_REQUEST });
    }
  });
});
