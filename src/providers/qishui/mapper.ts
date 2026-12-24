import type {
  Album,
  Artist,
  Page,
  Playlist,
  SearchResult,
  SearchType,
  Song,
} from '../../types/index.js';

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

function mapSongEntity(entity: Record<string, unknown>): Song | null {
  const wrapper = isRecord(entity.track_wrapper) ? entity.track_wrapper : undefined;
  const track = isRecord(entity.track) ? entity.track : (wrapper && isRecord(wrapper.track) ? wrapper.track : undefined);
  if (!track) return null;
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
  };
  if (coverUrl) song.coverUrl = coverUrl;
  return song;
}

function mapPlaylistEntity(entity: Record<string, unknown>): Playlist | null {
  const item = isRecord(entity.playlist) ? entity.playlist : undefined;
  if (!item) return null;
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
  if (creatorId) playlist.creator = { id: creatorId, name: creatorName ?? '' };
  const description = stringValue(item.desc);
  if (description) playlist.description = description;
  return playlist;
}

function mapArtistEntity(entity: Record<string, unknown>): Artist | null {
  const item = isRecord(entity.artist) ? entity.artist : undefined;
  if (!item) return null;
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

function mapAlbumEntity(entity: Record<string, unknown>): Album | null {
  const item = isRecord(entity.album) ? entity.album : undefined;
  if (!item) return null;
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
