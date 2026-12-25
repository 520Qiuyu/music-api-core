import type {
  Album,
  AlbumDetail,
  Artist,
  ArtistDetail,
  Lyric,
  LyricLine,
  Page,
  Playlist,
  PlaylistDetail,
  QualityLevel,
  QualityLevelExt,
  SearchResult,
  SearchType,
  Song,
  SongDetail,
  SongUrl,
} from '../../types/index.js';
import { QISHUI_QUALITY_LEVELS } from '../../types/index.js';

interface SearchMeta {
  page: number;
  pageSize: number;
  searchId: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

/** 按客户端的 URLInfo 规则拼接封面 / 头像地址。 */
export function mapImageUrl(value: unknown, width = 400, height = 400): string | undefined {
  if (!isRecord(value)) return undefined;
  const uri = stringValue(value.uri);
  const urls = Array.isArray(value.urls)
    ? value.urls.map(stringValue).filter((url): url is string => Boolean(url))
    : [];
  if (!urls[0]) return undefined;
  if (value.need_complete_url === true) return urls[0];
  if (!uri) return urls[0];
  const prefix = stringValue(value.template_prefix);
  const suffix = prefix
    ? `${prefix}-crop-center:${width}:${height}.jpg`
    : `c5_${width}x${height}.jpg`;
  return `${urls[0]}${uri}~${suffix}`;
}

function mapArtistBriefs(value: unknown): Array<{ id: string; name: string }> {
  if (!Array.isArray(value)) return [];
  const artists: Array<{ id: string; name: string }> = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const id = stringValue(item.id);
    if (!id) continue;
    artists.push({ id, name: stringValue(item.name) ?? stringValue(item.simple_display_name) ?? '' });
  }
  return artists;
}

function mapVideoArtistBriefs(value: unknown): Array<{ id: string; name: string }> {
  if (!Array.isArray(value)) return [];
  const artists: Array<{ id: string; name: string }> = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const user = isRecord(item.user_info) ? item.user_info : undefined;
    const id = stringValue(item.id)
      ?? stringValue(item.artist_id)
      ?? stringValue(user?.id)
      ?? stringValue(user?.artist_id)
      ?? stringValue(user?.sec_uid)
      ?? '';
    const name = stringValue(item.name)
      ?? stringValue(item.simple_display_name)
      ?? stringValue(item.nickname)
      ?? stringValue(user?.nickname)
      ?? stringValue(user?.name)
      ?? '';
    if (!id && !name) continue;
    artists.push({ id, name });
  }
  return artists;
}

function mapVideoRecord(video: Record<string, unknown>): Song | null {
  const id = stringValue(video.video_id) ?? stringValue(video.id) ?? stringValue(video.vid);
  if (!id) return null;
  const artists = mapVideoArtistBriefs(video.artists);
  const videoType = stringValue(video.type)?.toLowerCase();
  const song: Song = {
    id,
    name: stringValue(video.title) ?? stringValue(video.description) ?? '',
    artists: artists.length ? artists : null,
    album: null,
    duration: numberValue(video.duration) ?? 0,
    source: 'qishui',
    type: videoType === 'mv' ? 'mv' : 'video',
  };
  const coverUrl = mapImageUrl(video.cover_url ?? video.share_cover_url ?? video.image_url, 400, 400);
  if (coverUrl) song.coverUrl = coverUrl;
  return song;
}

function mapTrackRecord(track: Record<string, unknown>): Song | null {
  const id = stringValue(track.id);
  if (!id) return null;

  const albumRecord = isRecord(track.album) ? track.album : undefined;
  const coverUrl = mapImageUrl(albumRecord?.url_cover);
  const album = {
    id: stringValue(albumRecord?.id) ?? '',
    name: stringValue(albumRecord?.name) ?? '',
    ...(coverUrl ? { coverUrl } : {}),
  };
  const song: Song = {
    id,
    name: stringValue(track.name) ?? stringValue(track.sub_name) ?? '',
    artists: mapArtistBriefs(track.artists),
    album,
    duration: numberValue(track.duration) ?? 0,
    source: 'qishui',
    type: 'song',
  };
  if (coverUrl) song.coverUrl = coverUrl;
  return song;
}

/** 将搜索 / 歌单条目中的 track 或 track_wrapper.track 映射为统一歌曲。 */
export function mapSongEntity(entity: Record<string, unknown>): Song | null {
  if (isRecord(entity.video)) return mapVideoRecord(entity.video);
  const wrapper = isRecord(entity.track_wrapper) ? entity.track_wrapper : undefined;
  const track = isRecord(entity.track) ? entity.track : (wrapper && isRecord(wrapper.track) ? wrapper.track : undefined);
  return track ? mapTrackRecord(track) : null;
}

function mapPlaylistRecord(item: Record<string, unknown>): Playlist | null {
  const id = stringValue(item.id);
  if (!id) return null;
  const coverUrl = mapImageUrl(item.url_cover);
  const owner = isRecord(item.owner) ? item.owner : undefined;
  const creatorId = stringValue(owner?.id);
  const creatorName = stringValue(owner?.nickname);
  const playlist: Playlist = {
    id,
    name: stringValue(item.title) ?? stringValue(item.name) ?? '',
    trackCount: numberValue(item.count_tracks) ?? 0,
    source: 'qishui',
  };
  if (coverUrl) playlist.coverUrl = coverUrl;
  if (creatorId) {
    const creator: NonNullable<Playlist['creator']> = { id: creatorId, name: creatorName ?? '' };
    const avatarUrl = mapImageUrl(owner?.avatar ?? owner?.thumb_avatar_url ?? owner?.medium_avatar_url, 100, 100);
    if (avatarUrl) creator.avatarUrl = avatarUrl;
    playlist.creator = creator;
  }
  const description = stringValue(item.desc);
  if (description) playlist.description = description;
  const stats = isRecord(item.stats) ? item.stats : undefined;
  const collectCount = numberValue(stats?.count_collected);
  if (collectCount !== undefined) playlist.collectCount = collectCount;
  const shareCount = numberValue(stats?.count_shared);
  if (shareCount !== undefined) playlist.shareCount = shareCount;
  const commentCount = numberValue(stats?.count_commented);
  if (commentCount !== undefined) playlist.commentCount = commentCount;
  return playlist;
}

function mapPlaylistEntity(entity: Record<string, unknown>): Playlist | null {
  const item = isRecord(entity.playlist) ? entity.playlist : undefined;
  return item ? mapPlaylistRecord(item) : null;
}

function mapArtistRecord(item: Record<string, unknown>): Artist | null {
  const id = stringValue(item.id);
  if (!id) return null;
  const avatarUrl = mapImageUrl(item.url_avatar, 200, 200);
  const stats = isRecord(item.stats) ? item.stats : undefined;
  const profile = isRecord(item.artist_profile) ? item.artist_profile : undefined;
  const artist: Artist = {
    id,
    name: stringValue(item.name) ?? stringValue(item.simple_display_name) ?? '',
    source: 'qishui',
  };
  if (avatarUrl) artist.avatarUrl = avatarUrl;
  const fansCount = numberValue(stats?.count_collected);
  if (fansCount !== undefined) artist.fansCount = fansCount;
  const briefDesc = stringValue(profile?.intro);
  if (briefDesc) artist.briefDesc = briefDesc;
  return artist;
}

function mapArtistEntity(entity: Record<string, unknown>): Artist | null {
  const item = isRecord(entity.artist) ? entity.artist : undefined;
  return item ? mapArtistRecord(item) : null;
}

function mapAlbumRecord(item: Record<string, unknown>): Album | null {
  const id = stringValue(item.id);
  if (!id) return null;
  const coverUrl = mapImageUrl(item.url_cover);
  const album: Album = {
    id,
    name: stringValue(item.name) ?? '',
    artists: mapArtistBriefs(item.artists),
    source: 'qishui',
  };
  if (coverUrl) album.coverUrl = coverUrl;
  const releaseDate = numberValue(item.release_date);
  if (releaseDate !== undefined && releaseDate > 0) {
    album.publishTime = releaseDate > 1e12 ? releaseDate : releaseDate * 1000;
  }
  const songCount = numberValue(item.count_tracks);
  if (songCount !== undefined) album.songCount = songCount;
  return album;
}

function mapAlbumEntity(entity: Record<string, unknown>): Album | null {
  const item = isRecord(entity.album) ? entity.album : undefined;
  return item ? mapAlbumRecord(item) : null;
}

const ENTITY_KEYS: Record<SearchType, string> = {
  song: 'track',
  playlist: 'playlist',
  artist: 'artist',
  album: 'album',
};

const GROUP_IDS: Record<SearchType, string> = {
  song: 'tracks',
  playlist: 'playlists',
  artist: 'artists',
  album: 'albums',
};

function pageMeta(raw: Record<string, unknown>, type: SearchType, meta: SearchMeta) {
  const groups = Array.isArray(raw.result_groups) ? raw.result_groups.filter(isRecord) : [];
  const entityKey = ENTITY_KEYS[type];
  const target = groups.find((group) => group.id === GROUP_IDS[type])
    ?? groups.find((group) => Array.isArray(group.data) && group.data.some((row) => (
      isRecord(row) && isRecord(row.entity) && isRecord(row.entity[entityKey])
    )));
  const rows = target && Array.isArray(target.data) ? target.data : [];
  const entities: Record<string, unknown>[] = [];
  for (const row of rows) {
    if (!isRecord(row) || !isRecord(row.entity)) continue;
    entities.push(row.entity);
  }
  const hasMoreValue = target?.has_more;
  const hasMore = hasMoreValue === true || hasMoreValue === 1 || hasMoreValue === 'true';
  const nextCursor = stringValue(target?.next_cursor);
  const page: Page<unknown> = {
    items: [],
    total: 0,
    page: meta.page,
    pageSize: meta.pageSize,
    hasMore,
    searchId: meta.searchId,
  };
  if (nextCursor) page.nextCursor = nextCursor;
  return { entities, page };
}

/** 将 /luna/pc/playlist/detail 映射为歌单信息 + 与搜索一致的歌曲分页。 */
export function mapQishuiPlaylistDetail(
  raw: Record<string, unknown>,
  meta: { page: number; pageSize: number },
): PlaylistDetail | null {
  const playlistRaw = isRecord(raw.playlist) ? raw.playlist : undefined;
  const base = playlistRaw ? mapPlaylistRecord(playlistRaw) : null;
  if (!playlistRaw || !base) return null;

  const songs: Song[] = [];
  const seen = new Set<string>();
  const append = (song: Song | null) => {
    if (!song || seen.has(song.id)) return;
    seen.add(song.id);
    songs.push(song);
  };

  const media = Array.isArray(raw.media_resources) ? raw.media_resources : [];
  for (const row of media) {
    if (!isRecord(row) || !isRecord(row.entity)) continue;
    append(mapSongEntity(row.entity));
  }
  if (songs.length === 0 && Array.isArray(raw.tracks)) {
    for (const track of raw.tracks) {
      if (isRecord(track)) append(mapTrackRecord(track));
    }
  }

  const hasMoreValue = raw.has_more;
  const page: Page<Song> = {
    items: songs,
    total: base.trackCount > 0 ? base.trackCount : songs.length,
    page: meta.page,
    pageSize: meta.pageSize,
    hasMore: hasMoreValue === true || hasMoreValue === 1 || hasMoreValue === 'true',
  };
  const nextCursor = stringValue(raw.next_cursor);
  if (nextCursor) page.nextCursor = nextCursor;

  const detail: PlaylistDetail = { ...base, songs: page };
  const createTime = numberValue(playlistRaw.create_time);
  if (createTime !== undefined && createTime > 0) {
    detail.createTime = createTime > 1e12 ? createTime : createTime * 1000;
  }
  const updateTime = numberValue(playlistRaw.update_time);
  if (updateTime !== undefined && updateTime > 0) {
    detail.updateTime = updateTime > 1e12 ? updateTime : updateTime * 1000;
  }
  if (Array.isArray(playlistRaw.tags)) {
    const tags = playlistRaw.tags.map(stringValue).filter((tag): tag is string => Boolean(tag));
    if (tags.length) detail.tags = tags;
  }
  return detail;
}

export function mapQishuiSearch(raw: Record<string, unknown>, type: 'song', meta: SearchMeta): Page<Song>;
export function mapQishuiSearch(raw: Record<string, unknown>, type: 'playlist', meta: SearchMeta): Page<Playlist>;
export function mapQishuiSearch(raw: Record<string, unknown>, type: 'artist', meta: SearchMeta): Page<Artist>;
export function mapQishuiSearch(raw: Record<string, unknown>, type: 'album', meta: SearchMeta): Page<Album>;
export function mapQishuiSearch(raw: Record<string, unknown>, type: SearchType, meta: SearchMeta): SearchResult;
export function mapQishuiSearch(raw: Record<string, unknown>, type: SearchType, meta: SearchMeta): SearchResult {
  const { entities, page } = pageMeta(raw, type, meta);
  switch (type) {
    case 'playlist': {
      const items = entities.map(mapPlaylistEntity).filter((item): item is Playlist => item !== null);
      return { ...page, items, total: items.length };
    }
    case 'artist': {
      const items = entities.map(mapArtistEntity).filter((item): item is Artist => item !== null);
      return { ...page, items, total: items.length };
    }
    case 'album': {
      const items = entities.map(mapAlbumEntity).filter((item): item is Album => item !== null);
      return { ...page, items, total: items.length };
    }
    default: {
      const items = entities.map(mapSongEntity).filter((item): item is Song => item !== null);
      return { ...page, items, total: items.length };
    }
  }
}

function mapQuality(value: unknown): QualityLevel | undefined {
  const key = stringValue(value)?.toLowerCase();
  return key && (QISHUI_QUALITY_LEVELS as readonly string[]).includes(key)
    ? key as QualityLevel
    : undefined;
}

function parseKrc(content: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const match = /^\[(\d+),(\d+)\](.*)$/.exec(rawLine.trim());
    if (!match) continue;
    const time = Number(match[1]);
    const text = (match[3] ?? '').replace(/<[^>]*>/g, '').trim();
    if (!Number.isFinite(time) || !text) continue;
    lines.push({ time, text });
  }
  return lines.sort((a, b) => a.time - b.time);
}

function parseLrc(content: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const tags = Array.from(rawLine.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g));
    if (tags.length === 0) continue;
    const text = rawLine.replace(/\[[^\]]+\]/g, '').trim();
    if (!text) continue;
    for (const tag of tags) {
      const minutes = Number(tag[1]);
      const seconds = Number(tag[2]);
      const fraction = tag[3] ? Number(tag[3].padEnd(3, '0')) : 0;
      const time = minutes * 60_000 + seconds * 1000 + fraction;
      if (Number.isFinite(time)) lines.push({ time, text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

function parseLyricContent(content: string): LyricLine[] {
  if (/^\s*\[\d+,\d+\]/m.test(content)) return parseKrc(content);
  return parseLrc(content);
}

function serializeLrc(lines: LyricLine[]): string {
  return lines.map((line) => {
    const minutes = Math.floor(line.time / 60_000);
    const seconds = Math.floor((line.time % 60_000) / 1000);
    const hundredths = Math.floor((line.time % 1000) / 10);
    return `[${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}]${line.text}`;
  }).join('\n');
}

function plainLyricText(content: string): string {
  if (!content) return '';
  const lines = parseLyricContent(content);
  return lines.length ? lines.map((line) => line.text).join('\n') : content.trim();
}

export interface QishuiTrackBundle {
  detail: SongDetail;
  qualities: QualityLevel[];
  lyric: Lyric;
  videoOptions: Array<{ upstreamQuality: string; url: SongUrl }>;
}

export interface QishuiVideoBundle {
  detail: SongDetail;
  videoOptions: Array<{ quality: QualityLevel; url: string; bitrate: number; size: number }>;
}

export function mapQishuiVideoDetail(
  raw: Record<string, unknown>,
  type: 'mv' | 'video',
  _fallbackId: string,
): QishuiVideoBundle | null {
  const video = isRecord(raw.video) ? raw.video : undefined;
  const base = video ? mapVideoRecord(video) : null;
  if (!base) return null;

  const playerInfos = Array.isArray(raw.player_infos)
    ? raw.player_infos.filter((item): item is Record<string, unknown> => isRecord(item))
    : [];
  let videoList: Record<string, unknown>[] = [];
  // 优先完整视频模型（type=1），跳过后续剪辑片段（type=3）。
  for (const info of playerInfos) {
    let model: Record<string, unknown> | undefined;
    try {
      const parsed: unknown = typeof info.video_model === 'string' ? JSON.parse(info.video_model) : info.video_model;
      if (isRecord(parsed)) model = parsed;
    } catch {
      model = undefined;
    }
    const list = model && Array.isArray(model.video_list)
      ? model.video_list.filter((item): item is Record<string, unknown> => isRecord(item))
      : [];
    if (list.length > 0) {
      videoList = list;
      break;
    }
  }

  const qualityMap = new Map<string, QualityLevelExt>();
  const videoOptions: QishuiVideoBundle['videoOptions'] = [];
  let largestSize: number | undefined;
  for (const entry of videoList) {
    const url = stringValue(entry.main_url) ?? stringValue(entry.backup_url);
    const meta = isRecord(entry.video_meta) ? entry.video_meta : {};
    const rawQuality = stringValue(meta.quality)?.toLowerCase();
    if (!url || !rawQuality) continue;
    const bitrate = numberValue(meta.bitrate) ?? 0;
    const size = numberValue(meta.size) ?? 0;
    const quality = rawQuality as QualityLevel;
    videoOptions.push({ quality, url, bitrate, size });
    if (size > (largestSize ?? 0)) largestSize = size;
    const existing = qualityMap.get(rawQuality);
    if (!existing) {
      qualityMap.set(rawQuality, { level: quality, br: bitrate, size });
    } else if (bitrate > (existing.br ?? 0)) {
      existing.br = bitrate;
      existing.size = size;
    }
  }
  const detail: SongDetail = {
    ...base,
    type,
    quality: Array.from(qualityMap.values()),
    alias: [],
    ...(largestSize !== undefined ? { size: largestSize } : {}),
  };
  return { detail, videoOptions };
}

export function mapQishuiTrackDetail(raw: Record<string, unknown>, _fallbackId: string): QishuiTrackBundle | null {
  const track = isRecord(raw.track) ? raw.track : undefined;
  const base = track ? mapTrackRecord(track) : null;
  if (!track || !base) return null;

  const qualityRecords = Array.isArray(track.bit_rates)
    ? track.bit_rates.filter((item): item is Record<string, unknown> => isRecord(item))
    : [];
  const extended: QualityLevelExt[] = [];
  const qualities: QualityLevel[] = [];
  const seenQualities = new Set<QualityLevel>();
  for (const item of qualityRecords) {
    const level = mapQuality(item.quality);
    if (!level || seenQualities.has(level)) continue;
    seenQualities.add(level);
    qualities.push(level);
    const entry: QualityLevelExt = { level };
    const br = numberValue(item.br);
    const size = numberValue(item.size);
    if (br !== undefined) entry.br = br;
    if (size !== undefined) entry.size = size;
    extended.push(entry);
  }
  const largestSize = extended.reduce<number | undefined>((max, item) => (
    item.size !== undefined && (max === undefined || item.size > max) ? item.size : max
  ), undefined);
  const aliases = Array.isArray(track.alias)
    ? track.alias.map(stringValue).filter((item): item is string => Boolean(item))
    : (stringValue(track.sub_name) ? [stringValue(track.sub_name)!] : []);
  const detail: SongDetail = {
    ...base,
    quality: extended,
    alias: aliases,
    ...(largestSize !== undefined ? { size: largestSize } : {}),
  };

  const lyricRecord = isRecord(raw.lyric) ? raw.lyric : {};
  const content = typeof lyricRecord.content === 'string' ? lyricRecord.content : '';
  const translations = isRecord(lyricRecord.translations) ? lyricRecord.translations : {};
  const translated = stringValue(translations.cn) ?? stringValue(lyricRecord.trans_content) ?? stringValue(lyricRecord.translation);
  const parsedLines = content ? parseLyricContent(content) : [];
  const lyricText = parsedLines.length ? parsedLines.map((line) => line.text).join('\n') : content.trim();
  const translatedText = translated ? plainLyricText(translated) : '';
  const lyric: Lyric = {
    lrc: parsedLines.length ? serializeLrc(parsedLines) : '',
    txt: lyricText,
    ...(translatedText ? { translate: translatedText } : {}),
  };

  const player = isRecord(raw.track_player) ? raw.track_player : {};
  let videoModel: Record<string, unknown> = {};
  try {
    const parsed: unknown = typeof player.video_model === 'string'
      ? JSON.parse(player.video_model)
      : player.video_model;
    if (isRecord(parsed)) videoModel = parsed;
  } catch {
    videoModel = {};
  }
  const videos = [
    ...(Array.isArray(videoModel.video_list) ? videoModel.video_list : []),
    ...(Array.isArray(videoModel.backup_video_list) ? videoModel.backup_video_list : []),
  ].filter((item): item is Record<string, unknown> => isRecord(item));
  const videoOptions: Array<{ upstreamQuality: string; url: SongUrl }> = [];
  for (const video of videos) {
    const mainUrl = stringValue(video.main_url) ?? stringValue(video.backup_url);
    const meta = isRecord(video.video_meta) ? video.video_meta : {};
    const upstreamQuality = stringValue(meta.quality)?.toLowerCase();
    const level = mapQuality(upstreamQuality);
    if (!mainUrl || !upstreamQuality || !level) continue;
    const url: SongUrl = { url: mainUrl, quality: level };
    videoOptions.push({ upstreamQuality, url });
  }

  return { detail, qualities, lyric, videoOptions };
}

function mapStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(stringValue).filter((item): item is string => Boolean(item)) : [];
}

export function mapQishuiArtistDetail(raw: Record<string, unknown>): ArtistDetail | null {
  const item = isRecord(raw.artist_info) ? raw.artist_info : (isRecord(raw.artist) ? raw.artist : undefined);
  const base = item ? mapArtistRecord(item) : null;
  if (!item || !base) return null;
  const profile = isRecord(item.artist_profile) ? item.artist_profile : {};
  const detail: ArtistDetail = {
    ...base,
    alias: mapStringArray(profile.alias ?? item.alias),
  };
  const songCount = numberValue(item.count_tracks);
  if (songCount !== undefined) detail.songCount = songCount;
  const hotSongs = Array.isArray(raw.hot_tracks)
    ? raw.hot_tracks.map((track) => (isRecord(track) ? mapTrackRecord(track) : null)).filter((song): song is Song => song !== null)
    : [];
  if (hotSongs.length) detail.hotSongs = hotSongs;
  const hotAlbums = Array.isArray(raw.hot_albums)
    ? raw.hot_albums.map((album) => (isRecord(album) ? mapAlbumRecord(album) : null)).filter((album): album is Album => album !== null)
    : [];
  if (hotAlbums.length) detail.hotAlbums = hotAlbums;
  return detail;
}

interface PagedMeta {
  page: number;
  pageSize: number;
}

function pagedFlags(raw: Record<string, unknown>, meta: PagedMeta, itemsCount: number) {
  const hasMoreValue = raw.has_more;
  const page: Page<never> = {
    items: [],
    total: numberValue(raw.total) ?? itemsCount,
    page: meta.page,
    pageSize: meta.pageSize,
    hasMore: hasMoreValue === true || hasMoreValue === 1 || hasMoreValue === 'true',
  };
  const nextCursor = stringValue(raw.next_cursor);
  if (nextCursor) page.nextCursor = nextCursor;
  return page;
}

export function mapQishuiArtistTracksPage(raw: Record<string, unknown>, meta: PagedMeta): Page<Song> {
  const items = (Array.isArray(raw.tracks) ? raw.tracks : [])
    .map((track) => (isRecord(track) ? mapTrackRecord(track) : null))
    .filter((song): song is Song => song !== null);
  const page = pagedFlags(raw, meta, items.length);
  return { ...page, items };
}

export function mapQishuiArtistAlbumsPage(raw: Record<string, unknown>, meta: PagedMeta): Page<Album> {
  const list = Array.isArray(raw.albums) ? raw.albums : (Array.isArray(raw.album_list) ? raw.album_list : []);
  const items = list
    .map((album) => (isRecord(album) ? mapAlbumRecord(album) : null))
    .filter((album): album is Album => album !== null);
  const page = pagedFlags(raw, meta, items.length);
  return { ...page, items };
}

export function mapQishuiAlbumDetail(raw: Record<string, unknown>): AlbumDetail | null {
  const item = isRecord(raw.album_info) ? raw.album_info : (isRecord(raw.album) ? raw.album : undefined);
  const base = item ? mapAlbumRecord(item) : null;
  if (!item || !base) return null;
  const tracks = (Array.isArray(raw.tracks) ? raw.tracks : [])
    .map((track) => (isRecord(track) ? mapTrackRecord(track) : null))
    .filter((song): song is Song => song !== null);
  const detail: AlbumDetail = {
    ...base,
    songs: {
      items: tracks,
      total: tracks.length,
      page: 1,
      pageSize: tracks.length,
      hasMore: false,
    },
  };
  const intro = stringValue(item.intro);
  const pclines = Array.isArray(item.pclines)
    ? item.pclines.map(stringValue).filter((line): line is string => Boolean(line))
    : [];
  const description = intro || pclines.join('\n');
  if (description) detail.description = description;
  const company = stringValue(item.company);
  if (company) detail.company = company;
  return detail;
}
