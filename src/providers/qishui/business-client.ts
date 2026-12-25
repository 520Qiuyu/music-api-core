import { randomUUID } from 'node:crypto';
import { qishuiRequest } from 'qishui-sign/request';
import type {
  Album,
  AlbumDetail,
  ArtistDetail,
  Lyric,
  Page,
  PlaylistDetail,
  QualityLevel,
  SearchRequest,
  SearchResult,
  SearchType,
  Song,
  SongDetail,
  SongMediaType,
  SongUrl,
} from '../../types/index.js';
import type { NativeQishuiRequester, NativeQishuiResponse } from './login-client.js';
import {
  mapQishuiAlbumDetail,
  mapQishuiArtistAlbumsPage,
  mapQishuiArtistDetail,
  mapQishuiArtistTracksPage,
  mapQishuiPlaylistDetail,
  mapQishuiSearch,
  mapQishuiTrackDetail,
  mapQishuiVideoDetail,
  type QishuiTrackBundle,
  type QishuiVideoBundle,
} from './mapper.js';

const UPSTREAM_SEARCH_TYPES: Record<SearchType, string> = {
  song: 'track',
  playlist: 'playlist',
  artist: 'artist',
  album: 'album',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function defaultRequester(args: Parameters<NativeQishuiRequester>[0]): Promise<NativeQishuiResponse> {
  const response = await qishuiRequest({ ...args, full: true });
  return {
    status: response.status,
    headers: response.headers,
    json: response.json as unknown,
    url: response.url,
  };
}

function hasActiveHeader(headers: Record<string, unknown>, name: string): boolean {
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name);
  if (!key) return false;
  const value = headers[key];
  if (value === undefined || value === null || value === false || value === '' || value === '0') return false;
  return !(Array.isArray(value) && value.length === 0);
}

export class QishuiBusinessError extends Error {
  readonly upstreamCode?: string | number;

  constructor(readonly code: string, message: string, upstreamCode?: string | number, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'QishuiBusinessError';
    this.upstreamCode = upstreamCode;
  }
}

export interface QishuiBusinessClientOptions {
  deviceId?: string;
  installId?: string;
  versionName?: string;
  versionCode?: string;
  timeout?: number;
  /** 每次请求时读取当前登录 Cookie；未登录时可省略 */
  cookieProvider?: () => string | undefined;
  /** 测试或自定义传输；默认使用 qishui-sign/request 的 qishuiRequest */
  request?: NativeQishuiRequester;
}

/** 汽水音乐业务接口客户端（qishui-sign 原生签名请求 + 响应校验）。 */
export class QishuiBusinessClient {
  readonly deviceId: string;
  readonly installId: string;
  readonly versionName: string;
  readonly versionCode: string;
  readonly timeout: number;
  private readonly cookieProvider?: () => string | undefined;
  private readonly requester: NativeQishuiRequester;

  constructor(options: QishuiBusinessClientOptions = {}) {
    this.deviceId = options.deviceId || '7000000000000001';
    this.installId = options.installId || this.deviceId;
    this.versionName = options.versionName || '4.0.0';
    this.versionCode = options.versionCode || '40000000';
    this.timeout = options.timeout ?? 12000;
    this.cookieProvider = options.cookieProvider;
    this.requester = options.request ?? defaultRequester;
  }

  /** 发起一条 Luna 业务请求并返回校验通过的对象（status_code === 0）。 */
  async call(
    path: string,
    options: {
      method?: 'GET' | 'POST';
      query?: Record<string, unknown>;
      body?: unknown;
      headers?: Record<string, string>;
    } = {},
  ): Promise<Record<string, unknown>> {
    const cookie = this.cookieProvider?.() || '';
    const headers: Record<string, string> = {
      'x-luna-is-local-user': cookie ? '1' : '0',
      'x-luna-is-background-req': '0',
      'x-luna-background-type': 'foreground',
      ...options.headers,
    };

    let response: NativeQishuiResponse;
    try {
      response = await this.requester({
        path,
        method: options.method ?? 'GET',
        query: options.query ?? {},
        body: options.body,
        cookie: cookie || undefined,
        headers,
        deviceId: this.deviceId,
        options: {
          iid: this.installId,
          versionName: this.versionName,
          versionCode: this.versionCode,
          timeout: this.timeout,
        },
      });
    } catch (error) {
      throw new QishuiBusinessError('QISHUI_NETWORK', '汽水音乐请求失败', undefined, error);
    }

    if (!response || !Number.isInteger(response.status)) {
      throw new QishuiBusinessError('QISHUI_BAD_RESPONSE', '汽水音乐响应不完整');
    }
    if (response.status < 200 || response.status >= 300) {
      throw new QishuiBusinessError('QISHUI_HTTP_STATUS', `汽水音乐 HTTP ${response.status}`, response.status);
    }
    if (hasActiveHeader(response.headers, 'bdturing-verify')
      || hasActiveHeader(response.headers, 'x-tt-verify-passport-decision')) {
      throw new QishuiBusinessError('QISHUI_VERIFICATION_REQUIRED', '汽水音乐要求完成风控验证');
    }
    if (!isRecord(response.json)) {
      throw new QishuiBusinessError('QISHUI_BAD_RESPONSE', '汽水音乐响应不是 JSON 对象');
    }
    const statusCode = response.json.status_code;
    // 实测搜索成功响应只有 status_info / result_groups / extra，并不总带 status_code；
    // 仅在字段存在且非 0 时按业务错误处理。
    if (statusCode !== undefined && statusCode !== null && statusCode !== 0 && statusCode !== '0') {
      throw new QishuiBusinessError(
        'QISHUI_UPSTREAM_STATUS',
        '汽水音乐返回业务错误',
        typeof statusCode === 'string' || typeof statusCode === 'number' ? statusCode : undefined,
      );
    }
    return response.json;
  }

  async search(req: SearchRequest & { type: SearchType }): Promise<SearchResult> {
    const keyword = req.keyword.trim();
    if (!keyword) throw new QishuiBusinessError('QISHUI_KEYWORD_EMPTY', '搜索关键词为空');
    const page = Number.isInteger(req.page) && (req.page ?? 0) > 0 ? req.page! : 1;
    const pageSize = Number.isInteger(req.pageSize) && (req.pageSize ?? 0) > 0 ? req.pageSize! : 30;
    const searchId = req.searchId?.trim() || randomUUID();
    let cursor = req.cursor ?? '0';
    const upstreamType = UPSTREAM_SEARCH_TYPES[req.type];
    // 调用方已经给出 cursor 时只请求这一页；否则从首页游标依次推进到 page。
    const hops = req.cursor !== undefined ? 1 : page;

    for (let hop = 1; hop <= hops; hop++) {
      const raw = await this.call(`/luna/pc/search/${upstreamType}`, {
        method: 'GET',
        query: {
          q: keyword,
          cursor,
          search_id: searchId,
          search_method: 'input',
          debug_params: '',
          from_search_id: '',
          search_scene: '',
        },
      });
      if (!Array.isArray(raw.result_groups)) {
        throw new QishuiBusinessError('QISHUI_BAD_RESPONSE', '汽水音乐搜索响应缺少 result_groups');
      }
      const mapped = mapQishuiSearch(raw, req.type, { page, pageSize, searchId });
      if (hop === hops) return mapped;
      if (!mapped.hasMore || !mapped.nextCursor) {
        return { items: [], total: 0, page, pageSize, hasMore: false, searchId };
      }
      cursor = mapped.nextCursor;
    }
    return { items: [], total: 0, page, pageSize, hasMore: false, searchId };
  }

  private async fetchPlaylistPage(id: string, cursor: string, page: number, pageSize: number): Promise<PlaylistDetail> {
    const raw = await this.call('/luna/pc/playlist/detail', {
      method: 'GET',
      query: { playlist_id: id, cursor, count: pageSize },
    });
    const detail = mapQishuiPlaylistDetail(raw, { page, pageSize });
    if (!detail) {
      throw new QishuiBusinessError('QISHUI_PLAYLIST_RESPONSE_SHAPE', '汽水音乐歌单详情响应缺少 playlist');
    }
    return detail;
  }

  /**
   * 获取歌单信息与歌曲列表（GetPlaylistDetail，游标从空串开始）。
   * all 默认 true：拉取全部游标页并合并去重；all=false 时按 page/pageSize 返回单页。
   */
  async getPlaylist(id: string, page = 1, pageSize = 50, all = true): Promise<PlaylistDetail> {
    const playlistId = id.trim();
    if (!playlistId) throw new QishuiBusinessError('QISHUI_PLAYLIST_ID_EMPTY', '歌单 ID 为空');
    const targetPage = Number.isInteger(page) && page > 0 ? page : 1;
    const targetSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 50;

    if (all) {
      const collected: Song[] = [];
      const seenIds = new Set<string>();
      const seenCursors = new Set<string>();
      let cursor = '';
      let base: PlaylistDetail | null = null;
      const maxPages = 1000;

      for (let pageIndex = 1; pageIndex <= maxPages; pageIndex++) {
        if (seenCursors.has(cursor)) {
          throw new QishuiBusinessError('QISHUI_PLAYLIST_INCOMPLETE', '汽水音乐歌单游标重复，完整歌曲列表未取全');
        }
        seenCursors.add(cursor);
        const detail = await this.fetchPlaylistPage(playlistId, cursor, pageIndex, targetSize);
        base ??= detail;
        for (const song of detail.songs.items) {
          if (seenIds.has(song.id)) continue;
          seenIds.add(song.id);
          collected.push(song);
        }
        if (!detail.songs.hasMore) {
          const songs: Page<Song> = {
            items: collected,
            total: collected.length,
            page: 1,
            pageSize: collected.length,
            hasMore: false,
          };
          // 上游 count_tracks 可能包含未下发的曲目或视频资源，完整模式以实际返回的歌曲数为准。
          return { ...base, trackCount: collected.length, songs };
        }
        if (!detail.songs.nextCursor) {
          throw new QishuiBusinessError('QISHUI_PLAYLIST_INCOMPLETE', '汽水音乐歌单缺少下一页游标，完整歌曲列表未取全');
        }
        cursor = detail.songs.nextCursor;
      }
      throw new QishuiBusinessError('QISHUI_PLAYLIST_INCOMPLETE', '汽水音乐歌单页数超过安全上限');
    }

    let cursor = '';

    for (let hop = 1; hop <= targetPage; hop++) {
      const detail = await this.fetchPlaylistPage(playlistId, cursor, targetPage, targetSize);
      if (hop === targetPage) return detail;
      if (!detail.songs.hasMore || !detail.songs.nextCursor) {
        return {
          ...detail,
          songs: { items: [], total: detail.trackCount, page: targetPage, pageSize: targetSize, hasMore: false },
        };
      }
      cursor = detail.songs.nextCursor;
    }
    throw new QishuiBusinessError('QISHUI_PLAYLIST_RESPONSE_SHAPE', '汽水音乐歌单分页请求未返回结果');
  }

  /** GetTrackV2：歌曲基础信息、可用音质、歌词及播放资源。 */
  async getTrackBundle(id: string): Promise<QishuiTrackBundle> {
    const trackId = id.trim();
    if (!trackId) throw new QishuiBusinessError('QISHUI_TRACK_ID_EMPTY', '歌曲 ID 为空');
    const raw = await this.call('/luna/pc/track_v2', {
      method: 'POST',
      body: { track_id: trackId, media_type: 'track', queue_type: '' },
    });
    const bundle = mapQishuiTrackDetail(raw, trackId);
    if (!bundle) throw new QishuiBusinessError('QISHUI_TRACK_RESPONSE_SHAPE', '汽水音乐歌曲详情响应缺少 track');
    return bundle;
  }

  /** GetVideoV2：MV / 短视频详情与视频流资源。 */
  private async getVideoBundle(id: string, type: 'mv' | 'video'): Promise<QishuiVideoBundle> {
    const videoId = id.trim();
    if (!videoId) throw new QishuiBusinessError('QISHUI_VIDEO_ID_EMPTY', '视频 ID 为空');
    const raw = await this.call('/luna/pc/video_v2', {
      method: 'POST',
      body: {
        video_id: videoId,
        type: type === 'mv' ? 'mv' : 'ugc_video',
        scene_name: 'library',
        queue_type: 'favorite_track_playlist',
      },
    });
    const bundle = mapQishuiVideoDetail(raw, type, videoId);
    if (!bundle) throw new QishuiBusinessError('QISHUI_VIDEO_RESPONSE_SHAPE', '汽水音乐视频详情响应缺少 video');
    return bundle;
  }

  async getSong(id: string, type: SongMediaType = 'song'): Promise<SongDetail> {
    if (type === 'mv' || type === 'video') return (await this.getVideoBundle(id, type)).detail;
    return (await this.getTrackBundle(id)).detail;
  }

  async getSongQualities(id: string): Promise<QualityLevel[]> {
    return (await this.getTrackBundle(id)).qualities;
  }

  async getLyric(id: string): Promise<Lyric> {
    return (await this.getTrackBundle(id)).lyric;
  }

  async getSongUrl(id: string, quality?: QualityLevel, type: SongMediaType = 'song'): Promise<SongUrl> {
    if (type === 'mv' || type === 'video') {
      const bundle = await this.getVideoBundle(id, type);
      const matching = quality
        ? bundle.videoOptions.filter((option) => option.quality === quality)
        : [];
      const candidates = matching.length ? matching : bundle.videoOptions.slice();
      candidates.sort((a, b) => b.bitrate - a.bitrate);
      const picked = candidates[0];
      if (!picked) throw new QishuiBusinessError('QISHUI_VIDEO_URL_MISSING', '汽水音乐未返回可用视频资源');
      return { url: picked.url, quality: picked.quality };
    }
    const bundle = await this.getTrackBundle(id);
    const target = quality ?? 'highest';
    let picked = bundle.videoOptions.find((option) => option.upstreamQuality === target);
    if (!picked) {
      // 从目标档开始逐档递减；目标档缺失时返回下一档可用音质。
      const ladder = ['lossless', 'spatial', 'hi_res', 'highest', 'higher', 'medium'];
      const start = ladder.indexOf(target);
      for (const candidate of (start >= 0 ? ladder.slice(start) : ladder)) {
        picked = bundle.videoOptions.find((option) => option.upstreamQuality === candidate);
        if (picked) break;
      }
      // 已是最低档仍缺失时，返回当前可用的最佳一档。
      if (!picked && start > 0) {
        for (const candidate of ladder.slice(0, start)) {
          picked = bundle.videoOptions.find((option) => option.upstreamQuality === candidate);
          if (picked) break;
        }
      }
    }
    picked ??= bundle.videoOptions[0];
    if (!picked) throw new QishuiBusinessError('QISHUI_TRACK_URL_MISSING', '汽水音乐未返回可用播放资源');
    return picked.url;
  }

  private async getAllArtistSongs(artistId: string, pageSize: number): Promise<Page<Song>> {
    const collected: Song[] = [];
    const seenIds = new Set<string>();
    const seenCursors = new Set<string>();
    let cursor = '';
    for (let pageIndex = 1; pageIndex <= 1000; pageIndex++) {
      if (seenCursors.has(cursor)) {
        throw new QishuiBusinessError('QISHUI_ARTIST_INCOMPLETE', '汽水音乐歌手歌曲游标重复，完整歌曲列表未取全');
      }
      seenCursors.add(cursor);
      const raw = await this.call(`/luna/pc/artists/${encodeURIComponent(artistId)}/tracks`, {
        method: 'GET',
        query: { cursor, count: String(pageSize) },
      });
      const result = mapQishuiArtistTracksPage(raw, { page: pageIndex, pageSize });
      for (const song of result.items) {
        if (seenIds.has(song.id)) continue;
        seenIds.add(song.id);
        collected.push(song);
      }
      const nextCursor = result.nextCursor;
      const rawMore = raw.has_more;
      const explicitMore = rawMore === true || rawMore === 1 || rawMore === 'true' || rawMore === '1';
      const explicitEnd = rawMore === false || rawMore === 0 || rawMore === 'false' || rawMore === '0';
      if (explicitMore && (!nextCursor || nextCursor === cursor)) {
        throw new QishuiBusinessError('QISHUI_ARTIST_INCOMPLETE', '汽水音乐歌手歌曲分页信息不完整');
      }
      // 部分上游响应缺少 has_more；有歌曲且游标继续变化时继续翻页，空页或重复游标即结束。
      if (explicitEnd || !nextCursor || nextCursor === cursor || result.items.length === 0) {
        return {
          items: collected,
          total: collected.length,
          page: 1,
          pageSize: collected.length,
          hasMore: false,
        };
      }
      cursor = nextCursor;
    }
    throw new QishuiBusinessError('QISHUI_ARTIST_INCOMPLETE', '汽水音乐歌手歌曲页数超过安全上限');
  }

  async getArtist(id: string, page = 1, pageSize = 50, all = true): Promise<ArtistDetail> {
    const artistId = id.trim();
    if (!artistId) throw new QishuiBusinessError('QISHUI_ARTIST_ID_EMPTY', '歌手 ID 为空');
    const raw = await this.call(`/luna/pc/artists/${encodeURIComponent(artistId)}`, {
      method: 'GET',
      query: { locate_item_id: '' },
    });
    const detail = mapQishuiArtistDetail(raw);
    if (!detail) throw new QishuiBusinessError('QISHUI_ARTIST_RESPONSE_SHAPE', '汽水音乐歌手详情响应缺少 artist_info');
    const targetPage = Number.isInteger(page) && page > 0 ? page : 1;
    const targetSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 50;
    detail.songs = all
      ? await this.getAllArtistSongs(artistId, targetSize)
      : await this.getArtistSongs(artistId, targetPage, targetSize, false);
    return detail;
  }

  async getArtistSongs(id: string, page = 1, pageSize = 50, all = true): Promise<Page<Song>> {
    const artistId = id.trim();
    if (!artistId) throw new QishuiBusinessError('QISHUI_ARTIST_ID_EMPTY', '歌手 ID 为空');
    const targetPage = Number.isInteger(page) && page > 0 ? page : 1;
    const targetSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 50;
    // 上游部分响应忽略 count 且游标不稳定；按完整可用列表在本地分页，保证 page/pageSize 语义一致。
    const complete = await this.getAllArtistSongs(artistId, targetSize);
    if (all) {
      return {
        items: complete.items,
        total: complete.items.length,
        page: 1,
        pageSize: complete.items.length,
        hasMore: false,
      };
    }
    const start = (targetPage - 1) * targetSize;
    const items = complete.items.slice(start, start + targetSize);
    const end = start + items.length;
    const hasMore = end < complete.items.length;
    return {
      items,
      total: complete.items.length,
      page: targetPage,
      pageSize: targetSize,
      hasMore,
      ...(hasMore ? { nextCursor: String(end) } : {}),
    };
  }

  async getArtistAlbums(id: string, page = 1, pageSize = 50): Promise<Page<Album>> {
    const artistId = id.trim();
    if (!artistId) throw new QishuiBusinessError('QISHUI_ARTIST_ID_EMPTY', '歌手 ID 为空');
    const targetPage = Number.isInteger(page) && page > 0 ? page : 1;
    const targetSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 50;
    let cursor = '';
    for (let hop = 1; hop <= targetPage; hop++) {
      const raw = await this.call(`/luna/pc/artists/${encodeURIComponent(artistId)}/albums`, {
        method: 'GET',
        query: { cursor, count: String(targetSize) },
      });
      const result = mapQishuiArtistAlbumsPage(raw, { page: targetPage, pageSize: targetSize });
      if (hop === targetPage) return result;
      if (!result.hasMore || !result.nextCursor) {
        return { items: [], total: result.total, page: targetPage, pageSize: targetSize, hasMore: false };
      }
      cursor = result.nextCursor;
    }
    return { items: [], total: 0, page: targetPage, pageSize: targetSize, hasMore: false };
  }

  async getAlbum(id: string, page = 1, pageSize = 50, all = true): Promise<AlbumDetail> {
    const albumId = id.trim();
    if (!albumId) throw new QishuiBusinessError('QISHUI_ALBUM_ID_EMPTY', '专辑 ID 为空');
    const raw = await this.call(`/luna/pc/albums/${encodeURIComponent(albumId)}`, {
      method: 'GET',
      query: { ignore_tracks: false },
    });
    const detail = mapQishuiAlbumDetail(raw);
    if (!detail) throw new QishuiBusinessError('QISHUI_ALBUM_RESPONSE_SHAPE', '汽水音乐专辑详情响应缺少 album_info');
    if (!all) {
      const targetPage = Number.isInteger(page) && page > 0 ? page : 1;
      const targetSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 50;
      const allSongs = detail.songs.items;
      const start = (targetPage - 1) * targetSize;
      const items = allSongs.slice(start, start + targetSize);
      const end = start + items.length;
      const hasMore = end < allSongs.length;
      detail.songs = {
        items,
        total: allSongs.length,
        page: targetPage,
        pageSize: targetSize,
        hasMore,
        ...(hasMore ? { nextCursor: String(end) } : {}),
      };
    }
    return detail;
  }

  async getAlbumSongs(id: string, _page = 1, _pageSize = 50): Promise<Page<Song>> {
    return (await this.getAlbum(id)).songs;
  }
}
