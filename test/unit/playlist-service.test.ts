import { describe, expect, it, vi } from 'vitest';
import { ErrorCodes } from '../../src/errors/index.js';
import { createMemoryCache } from '../../src/infra/cache.js';
import { createLogger } from '../../src/infra/logger.js';
import { GlobalStore } from '../../src/infra/store.js';
import type { IProvider } from '../../src/providers/base.js';
import { PlaylistService } from '../../src/services/playlist.service.js';
import type { PlaylistDetail } from '../../src/types/index.js';

function buildService() {
  const detail: PlaylistDetail = {
    id: 'playlist-1',
    name: '测试歌单',
    trackCount: 1,
    source: 'qishui',
    songs: {
      items: [{ id: 'track-1', name: '歌曲一', artists: [], album: { id: '', name: '' }, duration: 1000, source: 'qishui' }],
      total: 1,
      page: 1,
      pageSize: 50,
      hasMore: false,
    },
  };
  const getPlaylist = vi.fn(async () => detail);
  const provider = { platform: 'qishui', getPlaylist } as unknown as IProvider;
  const service = new PlaylistService({
    providers: new Map([['qishui', provider]]),
    defaultPlatform: 'qishui',
    cache: createMemoryCache({ ttl: 300, max: 20 }),
    store: new GlobalStore(),
    logger: createLogger('silent'),
  });
  return { service, getPlaylist, detail };
}

describe('PlaylistService', () => {
  it('按平台获取歌单信息与歌曲列表，并缓存结果', async () => {
    const { service, getPlaylist, detail } = buildService();
    const first = await service.getPlaylist(' playlist-1 ', 2, 10, 'qishui');
    const second = await service.getPlaylist('playlist-1', 2, 10, 'qishui');
    expect(first).toBe(detail);
    expect(second).toBe(detail);
    expect(getPlaylist).toHaveBeenCalledTimes(1);
    expect(getPlaylist).toHaveBeenCalledWith('playlist-1', 1, 10, true);

    await service.getPlaylist('playlist-1', 2, 10, 'qishui', false);
    expect(getPlaylist).toHaveBeenCalledTimes(2);
    expect(getPlaylist).toHaveBeenLastCalledWith('playlist-1', 2, 10, false);
  });

  it('拒绝空歌单 ID 或非法分页参数', async () => {
    const { service } = buildService();
    for (const args of [
      ['   ', 1, 50],
      ['playlist-1', 0, 50],
      ['playlist-1', 1, 201],
    ] as const) {
      await expect(service.getPlaylist(args[0], args[1], args[2], 'qishui'))
        .rejects.toMatchObject({ code: ErrorCodes.BAD_REQUEST });
    }
  });
});
