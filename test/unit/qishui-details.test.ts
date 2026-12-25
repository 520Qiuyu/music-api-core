import { describe, expect, it } from 'vitest';
import type { QishuiRequestArgs } from 'qishui-sign/request';
import { QishuiBusinessClient } from '../../src/providers/qishui/business-client.js';
import type { NativeQishuiRequester } from '../../src/providers/qishui/login-client.js';
import { mapQishuiTrackDetail } from '../../src/providers/qishui/mapper.js';

function response(json: unknown) {
  return { status: 200, headers: {}, json, url: 'https://api.qishui.com/luna/pc/fixture' };
}

function track(id: string, name: string) {
  return {
    id,
    name,
    duration: 120000,
    artists: [{ id: 'artist-1', name: '歌手一' }],
    album: {
      id: 'album-1',
      name: '专辑一',
      url_cover: { uri: 'cover', urls: ['https://img.example/'], template_prefix: 'tpl' },
    },
    bit_rates: [
      { quality: 'medium', br: 64000, size: 1000000 },
      { quality: 'highest', br: 260000, size: 4000000 },
      { quality: 'lossless', br: 1500000, size: 25000000 },
    ],
  };
}

describe('QishuiBusinessClient track detail', () => {
  it('POST track_v2 映射歌曲详情、音质、播放链接与歌词文本', async () => {
    const calls: QishuiRequestArgs[] = [];
    const videoModel = {
      video_list: [
        {
          main_url: 'https://media.example/highest.m4a',
          video_meta: { quality: 'highest', bitrate: 260000 },
          encrypt_info: { encrypt: true, encryption_method: 'cenc-aes-ctr' },
        },
        {
          main_url: 'https://media.example/medium.m4a',
          video_meta: { quality: 'medium', bitrate: 64000 },
        },
      ],
    };
    const request: NativeQishuiRequester = async (args) => {
      calls.push(args);
      return response({
        track: track('song-1', '歌曲一'),
        lyric: { type: 'krc', content: '[1000,500]<0,200,0>你<200,100,0>好\n[2000,400]<0,200,0>世界' },
        track_player: { video_model: JSON.stringify(videoModel), expire_at: 1_800_000_000 },
        expire_at: 1_799_999_999,
      });
    };
    const client = new QishuiBusinessClient({ request, cookieProvider: () => 'sessionid=fixture' });

    const detail = await client.getSong('song-1');
    expect(detail).toMatchObject({
      id: 'song-1',
      name: '歌曲一',
      artists: [{ id: 'artist-1', name: '歌手一' }],
      album: {
        id: 'album-1',
        name: '专辑一',
        coverUrl: 'https://img.example/cover~tpl-crop-center:400:400.jpg',
      },
      duration: 120000,
      size: 25000000,
      source: 'qishui',
      alias: [],
    });
    expect(detail.quality).toEqual([
      { level: 'medium', br: 64000, size: 1000000 },
      { level: 'highest', br: 260000, size: 4000000 },
      { level: 'lossless', br: 1500000, size: 25000000 },
    ]);

    expect(await client.getSongQualities('song-1')).toEqual(['medium', 'highest', 'lossless']);
    const highUrl = await client.getSongUrl('song-1', 'highest');
    expect(highUrl).toEqual({
      url: 'https://media.example/highest.m4a',
      quality: 'highest',
    });
    const fallback = await client.getSongUrl('song-1', 'spatial');
    expect(fallback).toEqual({ url: 'https://media.example/highest.m4a', quality: 'highest' });
    expect(await client.getSongUrl('song-1', 'lossless')).toEqual({ url: 'https://media.example/highest.m4a', quality: 'highest' });
    expect(await client.getSongUrl('song-1', 'higher')).toEqual({ url: 'https://media.example/medium.m4a', quality: 'medium' });
    const defaultUrl = await client.getSongUrl('song-1');
    expect(defaultUrl.quality).toBe('highest');

    const lyric = await client.getLyric('song-1');
    expect(lyric).toEqual({
      lrc: '[00:01.00]你好\n[00:02.00]世界',
      txt: '你好\n世界',
    });
    expect(lyric).not.toHaveProperty('translate');

    expect(calls.length).toBeGreaterThanOrEqual(5);
    expect(calls[0]).toMatchObject({
      path: '/luna/pc/track_v2',
      method: 'POST',
      body: { track_id: 'song-1', media_type: 'track', queue_type: '' },
      cookie: 'sessionid=fixture',
      headers: { 'x-luna-is-local-user': '1' },
    });
  });

  it('歌词存在翻译时返回 translate，LRC 与纯文本分离', () => {
    const bundle = mapQishuiTrackDetail({
      track: track('song-translated', '翻译歌曲'),
      lyric: {
        content: '[00:01.00]你好\n[00:02.00]世界',
        translations: { cn: '[00:01.00]Hello\n[00:02.00]World' },
      },
    }, 'song-translated');
    expect(bundle?.lyric).toEqual({
      lrc: '[00:01.00]你好\n[00:02.00]世界',
      txt: '你好\n世界',
      translate: 'Hello\nWorld',
    });
  });

  it('type=mv/video 时使用 video_v2，其余 type 继续使用 track_v2', async () => {
    const calls: QishuiRequestArgs[] = [];
    const client = new QishuiBusinessClient({
      request: async (args) => {
        calls.push(args);
        if (args.path !== '/luna/pc/video_v2') throw new Error('unexpected path ' + args.path);
        const upstreamType = (args.body as Record<string, unknown>)?.type;
        if (upstreamType === 'mv') {
          return response({
            video: {
              video_id: 'mv-1', type: 'mv', title: 'MV 一', duration: 210000,
              cover_url: { urls: ['https://img.example/mv.jpeg'], need_complete_url: true },
              artists: [{ id: 'mv-artist', name: 'MV 歌手' }],
            },
            player_infos: [{
              video_model_type: 1,
              video_model: JSON.stringify({
                video_list: [
                  { main_url: 'https://media.example/mv-540.mp4', video_meta: { quality: 'normal', bitrate: 600000, size: 18000000, definition: '540p' } },
                  { main_url: 'https://media.example/mv-1080.mp4', video_meta: { quality: 'normal', bitrate: 2000000, size: 50000000, definition: '1080p' } },
                ],
              }),
            }],
          });
        }
        return response({
          video: {
            video_id: 'video-1', type: 'ugc_video', description: '短视频一', duration: 30000,
            artists: [{ user_info: { id: 'creator-1', nickname: '短视频创作者' } }],
          },
          player_infos: [{
            video_model_type: 1,
            video_model: JSON.stringify({
              video_list: [
                { main_url: 'https://media.example/video-adapt.mp4', video_meta: { quality: 'adapt', bitrate: 300000, size: 1200000 } },
                { main_url: 'https://media.example/video-normal.mp4', video_meta: { quality: 'normal', bitrate: 800000, size: 3000000 } },
              ],
            }),
          }],
        });
      },
    });

    const mv = await client.getSong('mv-1', 'mv');
    expect(mv).toMatchObject({
      id: 'mv-1', name: 'MV 一', type: 'mv', duration: 210000,
      artists: [{ id: 'mv-artist', name: 'MV 歌手' }], album: null,
      coverUrl: 'https://img.example/mv.jpeg', size: 50000000,
      quality: [{ level: 'normal', br: 2000000, size: 50000000 }],
      alias: [],
    });
    expect(await client.getSongUrl('mv-1', undefined, 'mv')).toEqual({
      url: 'https://media.example/mv-1080.mp4', quality: 'normal',
    });
    expect(await client.getSongUrl('mv-1', 'normal', 'mv')).toEqual({
      url: 'https://media.example/mv-1080.mp4', quality: 'normal',
    });

    const video = await client.getSong('video-1', 'video');
    expect(video).toMatchObject({
      id: 'video-1', name: '短视频一', type: 'video', duration: 30000,
      artists: [{ id: 'creator-1', name: '短视频创作者' }], album: null,
    });
    expect(await client.getSongUrl('video-1', 'adapt', 'video')).toEqual({
      url: 'https://media.example/video-adapt.mp4', quality: 'adapt',
    });

    expect(calls[0]).toMatchObject({
      path: '/luna/pc/video_v2', method: 'POST',
      body: {
        video_id: 'mv-1', type: 'mv', scene_name: 'library', queue_type: 'favorite_track_playlist',
      },
    });
    expect(calls.some((call) => call.body && (call.body as Record<string, unknown>).type === 'ugc_video')).toBe(true);
  });
});

describe('QishuiBusinessClient artist & album detail', () => {
  it('歌手详情、歌手歌曲与专辑列表分别映射', async () => {
    const calls: QishuiRequestArgs[] = [];
    const request: NativeQishuiRequester = async (args) => {
      calls.push(args);
      if (args.path.endsWith('/tracks')) {
        return response({
          tracks: [track('artist-song-1', '歌手歌曲一')],
          has_more: false,
          next_cursor: '',
        });
      }
      if (args.path.endsWith('/albums')) {
        return response({
          albums: [{
            id: 'album-1', name: '专辑一', count_tracks: 2, release_date: 1_700_000_000,
            artists: [{ id: 'artist-1', name: '歌手一' }],
            url_cover: { uri: 'album-cover', urls: ['https://img.example/'], template_prefix: 'tpl' },
          }],
          has_more: false,
          next_cursor: '',
        });
      }
      return response({
        artist_info: {
          id: 'artist-1', name: '歌手一', count_tracks: 12,
          stats: { count_collected: 5000 },
          artist_profile: { alias: ['别名一'], intro: '歌手简介' },
          url_avatar: { uri: 'avatar', urls: ['https://img.example/'], template_prefix: 'tpl' },
        },
        hot_tracks: [track('hot-song', '热门歌曲')],
      });
    };
    const client = new QishuiBusinessClient({ request });

    const artist = await client.getArtist('artist-1');
    expect(artist).toMatchObject({
      id: 'artist-1', name: '歌手一', avatarUrl: 'https://img.example/avatar~tpl-crop-center:200:200.jpg',
      fansCount: 5000, songCount: 12, alias: ['别名一'], briefDesc: '歌手简介', source: 'qishui',
    });
    expect(artist.hotSongs?.[0]?.id).toBe('hot-song');
    expect(artist.songs).toMatchObject({ total: 1, page: 1, pageSize: 1, hasMore: false });
    expect(artist.songs?.items.map((song) => song.id)).toEqual(['artist-song-1']);
    expect(calls[0]).toMatchObject({
      path: '/luna/pc/artists/artist-1', method: 'GET', query: { locate_item_id: '' },
    });
    expect(calls[1]).toMatchObject({
      path: '/luna/pc/artists/artist-1/tracks', method: 'GET', query: { cursor: '', count: '50' },
    });

    const songs = await client.getArtistSongs('artist-1', 1, 20);
    expect(songs).toMatchObject({ page: 1, pageSize: 1, hasMore: false, total: 1 });
    expect(songs.items[0]?.id).toBe('artist-song-1');
    expect(calls[2]).toMatchObject({
      path: '/luna/pc/artists/artist-1/tracks', method: 'GET', query: { cursor: '', count: '20' },
    });

    const albums = await client.getArtistAlbums('artist-1', 1, 10);
    expect(albums.items[0]).toMatchObject({
      id: 'album-1', name: '专辑一', songCount: 2,
      publishTime: 1_700_000_000_000, source: 'qishui',
    });
    expect(calls[3]).toMatchObject({
      path: '/luna/pc/artists/artist-1/albums', method: 'GET', query: { cursor: '', count: '10' },
    });
  });

  it('歌手详情 all 默认 true 沿游标合并全部歌曲并去重，all=false 只返回指定页', async () => {
    const trackCursors: string[] = [];
    const client = new QishuiBusinessClient({
      request: async (args) => {
        if (args.path.endsWith('/tracks')) {
          const cursor = String(args.query?.cursor ?? '');
          const count = Number(args.query?.count ?? 2);
          trackCursors.push(cursor);
          if (cursor === '') {
            return response({
              tracks: [track('song-a', '歌曲甲'), track('song-b', '歌曲乙')].slice(0, count),
              has_more: true,
              next_cursor: 'next-page',
            });
          }
          return response({
            tracks: [track('song-b', '歌曲乙'), track('song-c', '歌曲丙')].slice(0, count),
            has_more: false,
            next_cursor: '',
          });
        }
        return response({
          artist_info: { id: 'artist-1', name: '歌手一', count_tracks: 3 },
        });
      },
    });

    const detail = await client.getArtist('artist-1', 1, 2);
    expect(trackCursors).toEqual(['', 'next-page']);
    expect(detail.songs).toMatchObject({
      total: 3,
      page: 1,
      pageSize: 3,
      hasMore: false,
    });
    expect(detail.songs?.items.map((song) => song.id)).toEqual(['song-a', 'song-b', 'song-c']);
    expect(detail.songs?.nextCursor).toBeUndefined();

    const paginated = await client.getArtist('artist-1', 1, 1, false);
    expect(paginated.songs).toMatchObject({ total: 2, page: 1, pageSize: 1, hasMore: true, nextCursor: '1' });
    expect(paginated.songs?.items.map((song) => song.id)).toEqual(['song-a']);
    expect(trackCursors.slice(-2)).toEqual(['', 'next-page']);

    const allSongs = await client.getArtistSongs('artist-1', 1, 1);
    expect(allSongs).toMatchObject({ total: 2, page: 1, pageSize: 2, hasMore: false });
    expect(allSongs.items.map((song) => song.id)).toEqual(['song-a', 'song-b']);
  });

  it('专辑详情映射专辑信息与完整歌曲列表', async () => {
    const calls: QishuiRequestArgs[] = [];
    const client = new QishuiBusinessClient({
      request: async (args) => {
        calls.push(args);
        return response({
          album_info: {
            id: 'album-1', name: '专辑一', count_tracks: 2, release_date: 1_700_000_000,
            artists: [{ id: 'artist-1', name: '歌手一' }],
            url_cover: { uri: 'album-cover', urls: ['https://img.example/'], template_prefix: 'tpl' },
            intro: '专辑简介', company: '唱片公司',
            stats: { count_collected: 20 },
          },
          tracks: [track('album-song-1', '专辑歌曲一'), track('album-song-2', '专辑歌曲二')],
        });
      },
    });

    const album = await client.getAlbum('album-1');
    expect(album).toMatchObject({
      id: 'album-1', name: '专辑一', songCount: 2, description: '专辑简介', company: '唱片公司',
      publishTime: 1_700_000_000_000, source: 'qishui',
    });
    expect(album.songs).toMatchObject({ total: 2, page: 1, pageSize: 2, hasMore: false });
    expect(album.songs.items.map((song) => song.id)).toEqual(['album-song-1', 'album-song-2']);
    const firstPage = await client.getAlbum('album-1', 1, 1, false);
    expect(firstPage.songs).toMatchObject({ total: 2, page: 1, pageSize: 1, hasMore: true, nextCursor: '1' });
    expect(firstPage.songs.items.map((song) => song.id)).toEqual(['album-song-1']);
    const secondPage = await client.getAlbum('album-1', 2, 1, false);
    expect(secondPage.songs).toMatchObject({ total: 2, page: 2, pageSize: 1, hasMore: false });
    expect(secondPage.songs.items.map((song) => song.id)).toEqual(['album-song-2']);
    expect((await client.getAlbumSongs('album-1')).items).toHaveLength(2);
    expect(calls[0]).toMatchObject({
      path: '/luna/pc/albums/album-1', method: 'GET', query: { ignore_tracks: false },
    });
  });
});
