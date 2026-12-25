import { describe, expect, it } from 'vitest';
import type { QishuiRequestArgs } from 'qishui-sign/request';
import {
  QishuiBusinessClient,
  QishuiBusinessError,
} from '../../src/providers/qishui/business-client.js';
import type { NativeQishuiRequester } from '../../src/providers/qishui/login-client.js';

function response(json: unknown, status = 200, headers: Record<string, unknown> = {}) {
  return {
    status,
    headers,
    json,
    url: 'https://api.qishui.com/luna/pc/search/track',
  };
}

const fixtures = {
  track: {
    result_groups: [{
      id: 'tracks',
      has_more: true,
      next_cursor: '20',
      data: [{
        entity: {
          track: {
            id: 'track-1',
            name: '歌曲一',
            duration: 123000,
            artists: [{ id: 'artist-1', name: '歌手一' }],
            album: {
              id: 'album-1',
              name: '专辑一',
              url_cover: {
                uri: 'cover-uri',
                urls: ['https://img.example/'],
                template_prefix: 'tpl',
              },
            },
          },
        },
      }],
    }],
  },
  playlist: {
    result_groups: [{
      id: 'playlists',
      has_more: false,
      data: [{
        entity: {
          playlist: {
            id: 'playlist-1',
            title: '歌单一',
            desc: '歌单描述',
            count_tracks: 26,
            owner: { id: 'owner-1', nickname: '创建者' },
            url_cover: {
              uri: 'playlist-cover',
              urls: ['https://img.example/'],
              template_prefix: 'tpl',
            },
          },
        },
      }],
    }],
  },
  artist: {
    result_groups: [{
      id: 'artists',
      has_more: false,
      data: [{
        entity: {
          artist: {
            id: 'artist-1',
            name: '歌手一',
            stats: { count_collected: 1234 },
            artist_profile: { intro: '歌手简介' },
            url_avatar: {
              uri: 'avatar-uri',
              urls: ['https://img.example/'],
              template_prefix: 'tpl',
            },
          },
        },
      }],
    }],
  },
  album: {
    result_groups: [{
      id: 'albums',
      has_more: false,
      data: [{
        entity: {
          album: {
            id: 'album-1',
            name: '专辑一',
            count_tracks: 12,
            release_date: 1_700_000_000,
            artists: [{ id: 'artist-1', name: '歌手一' }],
            url_cover: {
              uri: 'album-cover',
              urls: ['https://img.example/'],
              template_prefix: 'tpl',
            },
          },
        },
      }],
    }],
  },
};

describe('QishuiBusinessClient.search', () => {
  it('四种类型统一映射，并使用 qishui-sign 对应的 GET 路径与参数', async () => {
    const calls: QishuiRequestArgs[] = [];
    const request: NativeQishuiRequester = async (args) => {
      calls.push(args);
      const type = args.path.split('/').at(-1);
      const json = type === 'track' ? fixtures.track
        : type === 'playlist' ? fixtures.playlist
          : type === 'artist' ? fixtures.artist
            : fixtures.album;
      return response(json);
    };
    const client = new QishuiBusinessClient({
      deviceId: '1234567890123',
      installId: '2234567890123',
      cookieProvider: () => 'sessionid=fixture-session',
      request,
    });

    const songs = await client.search({ keyword: '周杰伦', type: 'song', page: 1, pageSize: 10 });
    expect(songs).toMatchObject({ total: 1, page: 1, pageSize: 10, hasMore: true, nextCursor: '20' });
    expect(songs.items[0]).toEqual({
      id: 'track-1',
      name: '歌曲一',
      artists: [{ id: 'artist-1', name: '歌手一' }],
      album: {
        id: 'album-1',
        name: '专辑一',
        coverUrl: 'https://img.example/cover-uri~tpl-crop-center:400:400.jpg',
      },
  duration: 123000,
  coverUrl: 'https://img.example/cover-uri~tpl-crop-center:400:400.jpg',
  source: 'qishui',
  type: 'song',
});
    expect(songs.items[0]?.raw).toBeUndefined();
    expect(songs.searchId).toMatch(/^[0-9a-f-]{36}$/);

    const playlists = await client.search({ keyword: '周杰伦', type: 'playlist', pageSize: 10 });
    expect(playlists.items[0]).toEqual({
      id: 'playlist-1',
      name: '歌单一',
      coverUrl: 'https://img.example/playlist-cover~tpl-crop-center:400:400.jpg',
      trackCount: 26,
      creator: { id: 'owner-1', name: '创建者' },
      description: '歌单描述',
      source: 'qishui',
    });

    const artists = await client.search({ keyword: '周杰伦', type: 'artist', pageSize: 10 });
    expect(artists.items[0]).toEqual({
      id: 'artist-1',
      name: '歌手一',
      avatarUrl: 'https://img.example/avatar-uri~tpl-crop-center:200:200.jpg',
      fansCount: 1234,
      briefDesc: '歌手简介',
      source: 'qishui',
    });

    const albums = await client.search({ keyword: '周杰伦', type: 'album', pageSize: 10 });
    expect(albums.items[0]).toEqual({
      id: 'album-1',
      name: '专辑一',
      coverUrl: 'https://img.example/album-cover~tpl-crop-center:400:400.jpg',
      artists: [{ id: 'artist-1', name: '歌手一' }],
      publishTime: 1_700_000_000_000,
      songCount: 12,
      source: 'qishui',
    });

    expect(calls).toHaveLength(4);
    expect(calls.map((call) => call.path)).toEqual([
      '/luna/pc/search/track',
      '/luna/pc/search/playlist',
      '/luna/pc/search/artist',
      '/luna/pc/search/album',
    ]);
    for (const call of calls) {
      expect(call).toMatchObject({
        method: 'GET',
        deviceId: '1234567890123',
        cookie: 'sessionid=fixture-session',
        headers: {
          'x-luna-is-local-user': '1',
          'x-luna-is-background-req': '0',
          'x-luna-background-type': 'foreground',
        },
        options: { iid: '2234567890123', versionName: '4.0.0', versionCode: '40000000' },
      });
      expect(call.query).toMatchObject({
        q: '周杰伦',
        cursor: '0',
        search_method: 'input',
        debug_params: '',
        from_search_id: '',
        search_scene: '',
      });
      expect(call.query?.search_id).toMatch(/^[0-9a-f-]{36}$/);
      expect(call.query).not.toHaveProperty('search_type');
    }
  });

  it('未登录时以游客参数请求，空结果仍返回完整分页信息', async () => {
    let captured: QishuiRequestArgs | undefined;
    const client = new QishuiBusinessClient({
      request: async (args) => {
        captured = args;
        return response({ result_groups: [] });
      },
    });
    const page = await client.search({ keyword: '无结果', type: 'song', page: 1, pageSize: 15 });
    expect(page).toMatchObject({ items: [], total: 0, page: 1, pageSize: 15, hasMore: false });
    expect(page.searchId).toBeTruthy();
    expect(page.nextCursor).toBeUndefined();
    expect(captured?.cookie).toBeUndefined();
    expect(captured?.headers?.['x-luna-is-local-user']).toBe('0');
  });

  it('page 按游标顺序推进并复用同一个 search_id；也支持直接传 cursor/searchId', async () => {
    const calls: QishuiRequestArgs[] = [];
    const client = new QishuiBusinessClient({
      request: async (args) => {
        calls.push(args);
        const cursor = String(args.query?.cursor);
        if (cursor === '0') {
          return response({
            result_groups: [{
              id: 'tracks', has_more: true, next_cursor: '20',
              data: [{ entity: { track: { id: 'track-1', name: '第一页', duration: 1000 } } }],
            }],
          });
        }
        return response({
          result_groups: [{
            id: 'tracks', has_more: true, next_cursor: '40',
            data: [{ entity: { track: { id: 'track-2', name: '第二页', duration: 2000 } } }],
          }],
        });
      },
    });

    const second = await client.search({ keyword: '翻页', type: 'song', page: 2, pageSize: 1 });
    expect(calls).toHaveLength(2);
    expect(calls.map((call) => call.query?.cursor)).toEqual(['0', '20']);
    expect(calls[0]?.query?.search_id).toBe(calls[1]?.query?.search_id);
    expect(second).toMatchObject({ total: 1, page: 2, pageSize: 1, hasMore: true, nextCursor: '40' });
    expect(second.items[0]?.id).toBe('track-2');
    expect(second.searchId).toBe(calls[0]?.query?.search_id);

    calls.length = 0;
    const direct = await client.search({
      keyword: '翻页', type: 'song', page: 3, cursor: '99', searchId: 'fixed-search-id',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.query).toMatchObject({ cursor: '99', search_id: 'fixed-search-id' });
    expect(direct.searchId).toBe('fixed-search-id');
    expect(direct.page).toBe(3);
  });

  it('上游业务码、风控响应头和缺失搜索结构都会明确报错', async () => {
    const withResponse = (json: unknown, status = 200, headers: Record<string, unknown> = {}) => new QishuiBusinessClient({
      request: async () => response(json, status, headers),
    });
    await expect(withResponse({ status_code: 1000016 }).search({ keyword: 'x', type: 'song' }))
      .rejects.toMatchObject({ code: 'QISHUI_UPSTREAM_STATUS', upstreamCode: 1000016 });
    await expect(withResponse({ result_groups: [] }, 200, { 'bdturing-verify': '1' }).search({ keyword: 'x', type: 'song' }))
      .rejects.toMatchObject({ code: 'QISHUI_VERIFICATION_REQUIRED' });
    await expect(withResponse({}, 500).search({ keyword: 'x', type: 'song' }))
      .rejects.toMatchObject({ code: 'QISHUI_HTTP_STATUS', upstreamCode: 500 });
    await expect(withResponse({ status_code: 0 }).search({ keyword: 'x', type: 'song' }))
      .rejects.toBeInstanceOf(QishuiBusinessError);
    await expect(withResponse({ status_code: 0 }).search({ keyword: 'x', type: 'song' }))
      .rejects.toMatchObject({ code: 'QISHUI_BAD_RESPONSE' });
  });
});
