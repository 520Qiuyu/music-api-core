import { describe, expect, it } from 'vitest';
import type { QishuiRequestArgs } from 'qishui-sign/request';
import { QishuiBusinessClient } from '../../src/providers/qishui/business-client.js';
import type { NativeQishuiRequester } from '../../src/providers/qishui/login-client.js';

function response(json: unknown) {
  return {
    status: 200,
    headers: {},
    json,
    url: 'https://api.qishui.com/luna/pc/playlist/detail',
  };
}

function track(id: string, name: string) {
  return {
    id,
    name,
    duration: 123000,
    artists: [{ id: 'artist-1', name: '歌手一' }],
    album: {
      id: 'album-1',
      name: '专辑一',
      url_cover: { uri: 'cover-uri', urls: ['https://img.example/'], template_prefix: 'tpl' },
    },
  };
}

function playlistRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: 'playlist-1',
    title: '测试歌单',
    desc: '歌单描述',
    count_tracks: 2,
    url_cover: { uri: 'playlist-cover', urls: ['https://img.example/'], template_prefix: 'tpl' },
    owner: {
      id: 'owner-1',
      nickname: '创建者',
      avatar: {
        uri: 'avatar-id',
        urls: ['https://img.example/avatar.jpeg?from=test'],
        need_complete_url: true,
      },
    },
    stats: { count_collected: 1234, count_shared: 56, count_commented: 7 },
    create_time: 1_700_000_000,
    update_time: 1_700_000_100,
    tags: ['流行', '怀旧'],
    ...overrides,
  };
}

function detailResponse(options: {
  playlist?: unknown;
  media?: unknown[];
  tracks?: unknown[];
  hasMore?: boolean;
  nextCursor?: string;
} = {}) {
  return {
    status_info: { log_id: 'fixture' },
    has_more: options.hasMore ?? false,
    next_cursor: options.nextCursor,
    playlist: options.playlist === undefined ? playlistRecord() : options.playlist,
    media_resources: options.media ?? [
      { type: 'track', entity: { track_wrapper: { track: track('track-1', '歌曲一') } } },
      { type: 'track', entity: { track: track('track-2', '歌曲二') } },
      { type: 'track', entity: { track_wrapper: { track: track('track-1', '歌曲一') } } },
    ],
    ...(options.tracks ? { tracks: options.tracks } : {}),
  };
}

describe('QishuiBusinessClient.getPlaylist', () => {
  it('一次请求映射歌单信息、统计字段与统一歌曲列表', async () => {
    const calls: QishuiRequestArgs[] = [];
    const request: NativeQishuiRequester = async (args) => {
      calls.push(args);
      return response(detailResponse({ hasMore: true, nextCursor: '20' }));
    };
    const client = new QishuiBusinessClient({
      deviceId: '1234567890123',
      installId: '2234567890123',
      cookieProvider: () => 'sessionid=fixture',
      request,
    });

    const detail = await client.getPlaylist('playlist-1', 1, 50, false);
    expect(detail).toMatchObject({
      id: 'playlist-1',
      name: '测试歌单',
      coverUrl: 'https://img.example/playlist-cover~tpl-crop-center:400:400.jpg',
      trackCount: 2,
      creator: { id: 'owner-1', name: '创建者', avatarUrl: 'https://img.example/avatar.jpeg?from=test' },
      description: '歌单描述',
      collectCount: 1234,
      shareCount: 56,
      commentCount: 7,
      createTime: 1_700_000_000_000,
      updateTime: 1_700_000_100_000,
      tags: ['流行', '怀旧'],
      source: 'qishui',
    });
    expect(detail.songs).toEqual({
      items: [
        {
          id: 'track-1',
          name: '歌曲一',
          duration: 123000,
          artists: [{ id: 'artist-1', name: '歌手一' }],
          album: {
            id: 'album-1',
            name: '专辑一',
            coverUrl: 'https://img.example/cover-uri~tpl-crop-center:400:400.jpg',
          },
          coverUrl: 'https://img.example/cover-uri~tpl-crop-center:400:400.jpg',
          source: 'qishui',
          type: 'song',
        },
        {
          id: 'track-2',
          name: '歌曲二',
          duration: 123000,
          artists: [{ id: 'artist-1', name: '歌手一' }],
          album: {
            id: 'album-1',
            name: '专辑一',
            coverUrl: 'https://img.example/cover-uri~tpl-crop-center:400:400.jpg',
          },
          coverUrl: 'https://img.example/cover-uri~tpl-crop-center:400:400.jpg',
          source: 'qishui',
          type: 'song',
        },
      ],
      total: 2,
      page: 1,
      pageSize: 50,
      hasMore: true,
      nextCursor: '20',
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      path: '/luna/pc/playlist/detail',
      method: 'GET',
      cookie: 'sessionid=fixture',
      deviceId: '1234567890123',
      query: { playlist_id: 'playlist-1', cursor: '', count: 50 },
      headers: { 'x-luna-is-local-user': '1', 'x-luna-is-background-req': '0' },
      options: { iid: '2234567890123', versionName: '4.0.0', versionCode: '40000000' },
    });
  });

  it('media_resources 为空时使用 tracks[] 兜底', async () => {
    const client = new QishuiBusinessClient({
      request: async () => response(detailResponse({
        playlist: playlistRecord({ count_tracks: 1 }),
        media: [],
        tracks: [track('fallback-track', '兜底歌曲')],
      })),
    });
    const detail = await client.getPlaylist('playlist-1', 1, 20);
    expect(detail.songs.items).toHaveLength(1);
    expect(detail.songs.items[0]).toMatchObject({ id: 'fallback-track', name: '兜底歌曲', source: 'qishui' });
    expect(detail.songs.total).toBe(1);
  });

  it('page>1 沿 next_cursor 顺序请求，并返回目标页歌曲', async () => {
    const calls: QishuiRequestArgs[] = [];
    const client = new QishuiBusinessClient({
      request: async (args) => {
        calls.push(args);
        if (args.query?.cursor === '') {
          return response(detailResponse({
            playlist: playlistRecord({ count_tracks: 3 }),
            media: [{ type: 'track', entity: { track: track('track-1', '第一页') } }],
            hasMore: true,
            nextCursor: '20',
          }));
        }
        return response(detailResponse({
          playlist: playlistRecord({ count_tracks: 3 }),
          media: [
            { type: 'track', entity: { track: track('track-2', '第二页一') } },
            { type: 'track', entity: { track: track('track-3', '第二页二') } },
          ],
          hasMore: false,
        }));
      },
    });
    const detail = await client.getPlaylist('playlist-1', 2, 2, false);
    expect(calls).toHaveLength(2);
    expect(calls.map((call) => call.query?.cursor)).toEqual(['', '20']);
    expect(calls.map((call) => call.query?.count)).toEqual([2, 2]);
    expect(detail.songs).toMatchObject({
      total: 3,
      page: 2,
      pageSize: 2,
      hasMore: false,
      items: [{ id: 'track-2' }, { id: 'track-3' }],
    });
    expect(detail.songs.nextCursor).toBeUndefined();
  });

  it('缺少 playlist 或歌单 ID 为空时明确报错', async () => {
    const missing = new QishuiBusinessClient({
      request: async () => response(detailResponse({ playlist: null, media: [] })),
    });
    await expect(missing.getPlaylist('playlist-1')).rejects.toMatchObject({
      code: 'QISHUI_PLAYLIST_RESPONSE_SHAPE',
    });
    await expect(missing.getPlaylist('   ')).rejects.toMatchObject({
      code: 'QISHUI_PLAYLIST_ID_EMPTY',
    });
  });

  it('all 默认 true：沿游标拉取全部歌曲页并合并去重', async () => {
    const calls: QishuiRequestArgs[] = [];
    const client = new QishuiBusinessClient({
      request: async (args) => {
        calls.push(args);
        if (args.query?.cursor === '') {
          return response(detailResponse({
            playlist: playlistRecord({ count_tracks: 4 }),
            media: [
              { type: 'track', entity: { track: track('track-1', '歌曲一') } },
              { type: 'track', entity: { track: track('track-2', '歌曲二') } },
            ],
            hasMore: true,
            nextCursor: '20',
          }));
        }
        return response(detailResponse({
          playlist: playlistRecord({ count_tracks: 4 }),
          media: [
            { type: 'track', entity: { track: track('track-2', '歌曲二') } },
            { type: 'track', entity: { track: track('track-3', '歌曲三') } },
          ],
          hasMore: false,
        }));
      },
    });

    const detail = await client.getPlaylist('playlist-1', 3, 2);
    expect(calls.map((call) => call.query?.cursor)).toEqual(['', '20']);
    expect(calls.map((call) => call.query?.count)).toEqual([2, 2]);
    expect(detail.songs).toMatchObject({
      page: 1,
      pageSize: 3,
      total: 3,
      hasMore: false,
      items: [{ id: 'track-1' }, { id: 'track-2' }, { id: 'track-3' }],
    });
    expect(detail.songs.nextCursor).toBeUndefined();
    // 上游计数可能包含未下发的曲目/视频；完整模式按实际返回歌曲数修正 trackCount
    expect(detail.trackCount).toBe(3);
  });

  it('歌单混排歌曲、MV 和短视频时全部返回并映射 type', async () => {
    const client = new QishuiBusinessClient({
      request: async () => response(detailResponse({
        playlist: playlistRecord({ count_tracks: 3 }),
        media: [
          {
            type: 'video',
            entity: {
              video: {
                video_id: 'mv-1', type: 'mv', title: 'MV 一', duration: 180000,
                cover_url: { uri: 'mv-cover', urls: ['https://img.example/'], template_prefix: 'tpl' },
                artists: [{ id: 'artist-1', name: '歌手一' }],
              },
            },
          },
          { type: 'track', entity: { track_wrapper: { track: track('track-1', '歌曲一') } } },
          {
            type: 'video',
            entity: {
              video: {
                video_id: 'video-1', type: 'ugc_video', title: '短视频一', duration: 15000,
                cover_url: { urls: ['https://img.example/ugc.jpeg'], need_complete_url: true },
              },
            },
          },
        ],
      })),
    });

    const detail = await client.getPlaylist('playlist-mixed');
    expect(detail.trackCount).toBe(3);
    expect(detail.songs).toMatchObject({ total: 3, page: 1, pageSize: 3, hasMore: false });
    expect(detail.songs.items).toHaveLength(3);
    expect(detail.songs.items[0]).toMatchObject({
      id: 'mv-1', name: 'MV 一', type: 'mv', duration: 180000,
      artists: [{ id: 'artist-1', name: '歌手一' }], album: null, source: 'qishui',
    });
    expect(detail.songs.items[0]?.coverUrl).toContain('img.example');
    expect(detail.songs.items[1]).toMatchObject({
      id: 'track-1', name: '歌曲一', type: 'song',
      artists: [{ id: 'artist-1', name: '歌手一' }],
      album: { id: 'album-1', name: '专辑一' },
    });
    expect(detail.songs.items[2]).toMatchObject({
      id: 'video-1', name: '短视频一', type: 'video', duration: 15000,
      artists: null, album: null, source: 'qishui', coverUrl: 'https://img.example/ugc.jpeg',
    });
  });

  it('all=true 遇到缺失游标或游标重复时会明确报错', async () => {
    const missingCursor = new QishuiBusinessClient({
      request: async () => response(detailResponse({ hasMore: true, nextCursor: undefined })),
    });
    await expect(missingCursor.getPlaylist('playlist-1')).rejects.toMatchObject({
      code: 'QISHUI_PLAYLIST_INCOMPLETE',
    });

    const repeatedCursor = new QishuiBusinessClient({
      request: async () => response(detailResponse({ hasMore: true, nextCursor: '20' })),
    });
    await expect(repeatedCursor.getPlaylist('playlist-1')).rejects.toMatchObject({
      code: 'QISHUI_PLAYLIST_INCOMPLETE',
    });
  });
});
