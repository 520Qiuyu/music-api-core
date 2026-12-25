(function () {
  'use strict';

  const DEFAULT_API_PREFIX = 'http://localhost:3000/api/v1';
  const API_PREFIX = (document.documentElement.dataset.apiPrefix || DEFAULT_API_PREFIX).replace(/\/+$/, '');
  const PAGE_SIZE = 20;
  const PLAYLIST_PAGE_SIZE = 40;
  const TYPES = {
    song: { label: '歌曲', empty: '换一个歌名或歌手名再试试。' },
    playlist: { label: '歌单', empty: '换一个歌单关键词，或试试其他搜索类型。' },
    artist: { label: '歌手', empty: '换一个歌手名，或切换到歌曲搜索。' },
    album: { label: '专辑', empty: '换一个专辑名，或切换到歌曲搜索。' },
  };
  const SKELETON_COUNT = { song: 8, playlist: 8, artist: 10, album: 8 };
  const $ = (id) => document.getElementById(id);
  const elements = {
    form: $('search-form'),
    input: $('search-input'),
    submit: $('search-submit'),
    tabs: Array.from(document.querySelectorAll('[data-type]')),
    hot: Array.from(document.querySelectorAll('[data-keyword]')),
    preview: $('request-preview'),
    copy: $('copy-request'),
    list: $('result-list'),
    summary: $('results-summary'),
    typeLabel: $('results-type-label'),
    errorPanel: $('error-panel'),
    errorMessage: $('error-message'),
    retry: $('retry-button'),
    empty: $('empty-state'),
    emptyTitle: $('empty-title'),
    emptyDescription: $('empty-description'),
    emptyReset: $('empty-reset'),
    loadWrap: $('load-more-wrap'),
    loadMore: $('load-more'),
    endNote: $('list-end-note'),
  };
  const modal = {
    element: $('playlist-dialog'),
    close: $('playlist-dialog-close'),
    idForm: $('playlist-id-form'),
    idInput: $('playlist-id-input'),
    idSubmit: $('playlist-id-submit'),
    loading: $('playlist-dialog-loading'),
    error: $('playlist-dialog-error'),
    errorMessage: $('playlist-dialog-error-message'),
    retry: $('playlist-dialog-retry'),
    content: $('playlist-dialog-content'),
    cover: $('playlist-detail-cover'),
    title: $('playlist-dialog-title'),
    creatorAvatar: $('playlist-creator-avatar'),
    creator: $('playlist-detail-creator'),
    description: $('playlist-detail-desc'),
    statTracks: $('playlist-stat-tracks'),
    statCollect: $('playlist-stat-collect'),
    statShare: $('playlist-stat-share'),
    statComment: $('playlist-stat-comment'),
    times: $('playlist-detail-times'),
    songs: $('playlist-song-list'),
    loaded: $('playlist-loaded-count'),
    empty: $('playlist-song-empty'),
    summary: $('playlist-song-summary'),
    more: $('playlist-song-more'),
    loadMore: $('load-more-playlist-songs'),
    end: $('playlist-song-end'),
  };
  const entityModal = {
    element: $('entity-dialog'),
    close: $('entity-dialog-close'),
    mark: $('entity-dialog-mark'),
    kind: $('entity-dialog-kind'),
    loading: $('entity-dialog-loading'),
    loadingText: $('entity-dialog-loading-text'),
    error: $('entity-dialog-error'),
    errorMessage: $('entity-dialog-error-message'),
    retry: $('entity-dialog-retry'),
    content: $('entity-dialog-content'),
  };

  let state = {
    keyword: '周杰伦',
    type: 'song',
    page: 1,
    items: [],
    hasMore: false,
    nextCursor: undefined,
    searchId: undefined,
    loading: false,
    loadingMore: false,
    error: null,
    elapsedMs: 0,
  };
  let requestSeq = 0;
  let controller = null;
  const playlistDialog = {
    source: null,
    detail: null,
    songs: [],
    page: 1,
    loading: false,
    loadingMore: false,
    error: null,
    retryPage: 1,
    token: 0,
    controller: null,
  };
  const entityDialog = {
    type: null,
    source: null,
    payload: null,
    lyricMode: 'txt',
    suppressNativeClose: false,
    loading: false,
    error: null,
    token: 0,
    controller: null,
  };

  function create(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function readApiKey() {
    try {
      return localStorage.getItem('music-api-key') || '';
    } catch {
      return '';
    }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // 回退到传统复制方式
    }
    try {
      const helper = document.createElement('textarea');
      helper.value = text;
      helper.setAttribute('readonly', '');
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      const copied = typeof document.execCommand === 'function' && document.execCommand('copy');
      helper.remove();
      return Boolean(copied);
    } catch {
      return false;
    }
  }

  function formatDuration(milliseconds) {
    const total = Math.max(0, Math.round((Number(milliseconds) || 0) / 1000));
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  }

  function formatCount(value) {
    const count = Number(value);
    if (!Number.isFinite(count) || count < 0) return '';
    if (count >= 100_000_000) return (count / 100_000_000).toFixed(1).replace(/\.0$/, '') + ' 亿';
    if (count >= 10_000) return (count / 10_000).toFixed(1).replace(/\.0$/, '') + ' 万';
    return String(Math.round(count));
  }

  function safeImageUrl(value) {
    if (typeof value !== 'string' || !value) return null;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
    } catch {
      return null;
    }
  }

  function createCover(url, label) {
    const cover = create('div', 'cover');
    const name = typeof label === 'string' && label.trim() ? label.trim() : '♪';
    cover.append(create('span', '', Array.from(name)[0] || '♪'));
    const src = safeImageUrl(url);
    if (src) {
      const image = create('img');
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.referrerPolicy = 'no-referrer';
      image.addEventListener('error', () => image.classList.add('is-hidden'));
      image.src = src;
      cover.append(image);
    }
    return cover;
  }

  function buildParams(options) {
    const params = new URLSearchParams();
    params.set('keyword', state.keyword);
    params.set('type', state.type);
    params.set('page', String(options.page));
    params.set('pageSize', String(PAGE_SIZE));
    params.set('platform', 'qishui');
    if (options.cursor) params.set('cursor', options.cursor);
    if (options.searchId) params.set('searchId', options.searchId);
    return params;
  }

  async function requestSearch(params, signal) {
    const headers = { Accept: 'application/json' };
    const apiKey = readApiKey();
    if (apiKey) headers['X-API-Key'] = apiKey;
    let response;
    try {
      response = await fetch(API_PREFIX + '/search?' + params.toString(), { headers, signal, cache: 'no-store' });
    } catch (error) {
      if (error && error.name === 'AbortError') throw error;
      throw new Error('搜索服务暂时连接不上，请确认 music-api-core 正在运行。');
    }
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error('搜索服务返回了异常响应（HTTP ' + response.status + '）。');
    }
    if (!response.ok || !payload || payload.code !== 0) {
      throw new Error(payload && payload.message ? payload.message : '搜索请求未完成（HTTP ' + response.status + '）。');
    }
    const data = payload.data;
    if (!data || !Array.isArray(data.items)) throw new Error('搜索服务返回的结果结构不完整。');
    return data;
  }

  function renderSkeleton() {
    elements.list.dataset.type = state.type;
    elements.list.setAttribute('aria-busy', 'true');
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < SKELETON_COUNT[state.type]; index++) {
      fragment.append(create('div', 'skeleton-card'));
    }
    elements.list.replaceChildren(fragment);
    elements.empty.hidden = true;
    elements.loadWrap.hidden = true;
  }

  function buildSongCard(song) {
    const songType = song.type || 'song';
    const isSong = songType === 'song';
    const card = create('button', 'result-card song-card entity-open-card');
    card.type = 'button';
    card.dataset.songId = song.id || '';
    card.dataset.songType = songType;
    const typeLabel = songType === 'mv' ? 'MV' : (songType === 'video' ? '视频' : '歌曲');
    card.setAttribute('aria-label', '查看' + typeLabel + '“' + (song.name || '未命名' + typeLabel) + '”详情');
    card.addEventListener('click', () => openEntityDialog('song', song));
    const artists = Array.isArray(song.artists) ? song.artists.map((artist) => artist && artist.name).filter(Boolean) : [];
    card.append(createCover(song.coverUrl || (song.album && song.album.coverUrl), song.name || '♪'));

    const body = create('div', 'song-body');
    body.append(create('div', 'song-title', song.name || '未命名歌曲'));
    body.append(create('div', 'song-artists', artists.length ? artists.join(' / ') : '未知歌手'));
    const meta = create('div', 'song-meta');
    meta.append(create('span', 'source-tag', isSong ? 'QISHUI' : 'QISHUI ' + songType.toUpperCase()));
    meta.append(create('span', 'song-album', (song.album && song.album.name) || '未知专辑'));
    meta.append(create('span', 'song-duration', formatDuration(song.duration)));
    body.append(meta);
    card.append(body);
    return card;
  }

  function buildPlaylistCard(playlist) {
    const card = create('button', 'result-card media-card playlist-open-card');
    card.type = 'button';
    card.dataset.playlistId = playlist.id || '';
    card.setAttribute('aria-label', '查看歌单“' + (playlist.name || '未命名歌单') + '”详情');
    card.addEventListener('click', () => openPlaylistDialog(playlist));
    card.append(createCover(playlist.coverUrl, playlist.name || '♪'));
    const body = create('div', 'media-body');
    body.append(create('div', 'media-title', playlist.name || '未命名歌单'));
    const creator = playlist.creator && playlist.creator.name ? '创建者 · ' + playlist.creator.name : '汽水音乐歌单';
    body.append(create('div', 'media-sub', creator));
    if (playlist.description) body.append(create('div', 'media-desc', playlist.description));
    const foot = create('div', 'media-foot');
    foot.append(create('span', '', (Number(playlist.trackCount) || 0) + ' 首歌曲'));
    foot.append(create('span', '', '查看详情 →'));
    body.append(foot);
    card.append(body);
    return card;
  }

  function buildAlbumCard(album) {
    const card = create('button', 'result-card media-card entity-open-card');
    card.type = 'button';
    card.dataset.albumId = album.id || '';
    card.setAttribute('aria-label', '查看专辑“' + (album.name || '未命名专辑') + '”详情');
    card.addEventListener('click', () => openEntityDialog('album', album));
    card.append(createCover(album.coverUrl, album.name || '♪'));
    const body = create('div', 'media-body');
    body.append(create('div', 'media-title', album.name || '未命名专辑'));
    const artists = Array.isArray(album.artists) ? album.artists.map((artist) => artist && artist.name).filter(Boolean) : [];
    body.append(create('div', 'media-sub', artists.length ? artists.join(' / ') : '未知歌手'));
    if (album.publishTime) {
      const date = new Date(album.publishTime);
      if (!Number.isNaN(date.getTime())) body.append(create('div', 'media-desc', '发行于 ' + date.getFullYear() + ' 年'));
    }
    const foot = create('div', 'media-foot');
    foot.append(create('span', '', (Number(album.songCount) || 0) + ' 首歌曲'));
    foot.append(create('span', '', 'QISHUI'));
    body.append(foot);
    card.append(body);
    return card;
  }

  function buildArtistCard(artist) {
    const card = create('button', 'result-card artist-card entity-open-card');
    card.type = 'button';
    card.dataset.artistId = artist.id || '';
    card.setAttribute('aria-label', '查看歌手“' + (artist.name || '未知歌手') + '”详情');
    card.addEventListener('click', () => openEntityDialog('artist', artist));
    card.append(createCover(artist.avatarUrl, artist.name || '♪'));
    card.append(create('div', 'artist-name', artist.name || '未知歌手'));
    const fans = Number.isFinite(Number(artist.fansCount)) ? '粉丝 ' + formatCount(artist.fansCount) : '汽水音乐人';
    card.append(create('div', 'artist-fans', fans));
    card.append(create('div', 'artist-bio', artist.briefDesc || '这位歌手暂未填写简介。'));
    return card;
  }

  function renderItems() {
    const type = TYPES[state.type];
    elements.list.dataset.type = state.type;
    elements.list.setAttribute('aria-busy', 'false');
    elements.errorPanel.hidden = !state.error;
    elements.errorMessage.textContent = state.error || '';
    elements.empty.hidden = Boolean(state.error) || state.items.length > 0;

    if (state.items.length === 0) {
      elements.list.replaceChildren();
      elements.emptyTitle.textContent = '没有找到与“' + state.keyword + '”相关的' + type.label;
      elements.emptyDescription.textContent = type.empty;
      elements.summary.textContent = state.error
        ? '“' + state.keyword + '” · ' + type.label + ' · 请求未完成'
        : '“' + state.keyword + '” · ' + type.label + ' · 0 条结果';
      elements.loadWrap.hidden = true;
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const item of state.items) {
      const card = state.type === 'song' ? buildSongCard(item)
        : state.type === 'playlist' ? buildPlaylistCard(item)
          : state.type === 'artist' ? buildArtistCard(item)
            : buildAlbumCard(item);
      fragment.append(card);
    }
    elements.list.replaceChildren(fragment);
    elements.summary.textContent = '“' + state.keyword + '” · ' + type.label + ' · 已显示 ' + state.items.length
      + ' 条 · 第 ' + state.page + ' 页' + (state.elapsedMs ? ' · 用时 ' + state.elapsedMs + ' ms' : '');
    elements.loadWrap.hidden = false;
    elements.loadMore.hidden = !state.hasMore;
    elements.loadMore.disabled = state.loadingMore;
    elements.loadMore.setAttribute('aria-busy', String(state.loadingMore));
    elements.loadMore.querySelector('span').textContent = state.loadingMore ? '正在加载…' : '加载更多';
    elements.endNote.textContent = state.hasMore
      ? (state.nextCursor ? '下一页游标 ' + state.nextCursor : '上游仍有更多结果，但没有返回下一页游标。')
      : '已到达结果末尾，共加载 ' + state.items.length + ' 条。';
  }

  function paintControls() {
    const type = TYPES[state.type];
    elements.typeLabel.textContent = type.label;
    for (const tab of elements.tabs) {
      const selected = tab.dataset.type === state.type;
      tab.classList.toggle('is-active', selected);
      tab.setAttribute('aria-selected', String(selected));
    }
    elements.submit.setAttribute('aria-busy', String(state.loading));
    elements.submit.textContent = state.loading ? '搜索中…' : '搜索';
  }

  function syncUrl() {
    try {
      const params = new URLSearchParams();
      params.set('keyword', state.keyword);
      params.set('type', state.type);
      history.replaceState(null, '', location.pathname + '?' + params.toString());
    } catch {
      // 某些内嵌环境不允许修改地址栏，页面搜索本身不受影响。
    }
  }

  async function runSearch(reset) {
    const keyword = state.keyword.trim();
    if (!keyword) {
      state.error = '请输入搜索关键词后再开始搜索。';
      state.items = [];
      state.loading = false;
      state.loadingMore = false;
      renderItems();
      paintControls();
      elements.input.focus();
      return;
    }
    if (!reset && (!state.hasMore || !state.nextCursor)) return;

    if (controller) controller.abort();
    controller = new AbortController();
    const seq = ++requestSeq;
    const requestedPage = reset ? 1 : state.page + 1;
    const params = buildParams({
      page: requestedPage,
      cursor: reset ? undefined : state.nextCursor,
      searchId: reset ? undefined : state.searchId,
    });
    const previewUrl = API_PREFIX + '/search?' + params.toString();
    elements.preview.textContent = previewUrl;
    if (reset) {
      state.page = 1;
      state.items = [];
      state.hasMore = false;
      state.nextCursor = undefined;
      state.searchId = undefined;
      state.error = null;
      state.elapsedMs = 0;
      state.loading = true;
      state.loadingMore = false;
      renderSkeleton();
      elements.errorPanel.hidden = true;
      elements.summary.textContent = '正在搜索“' + keyword + '”的' + TYPES[state.type].label + '…';
      paintControls();
      syncUrl();
    } else {
      state.loadingMore = true;
      state.error = null;
      elements.loadMore.disabled = true;
      elements.loadMore.setAttribute('aria-busy', 'true');
      elements.loadMore.querySelector('span').textContent = '正在加载…';
      elements.errorPanel.hidden = true;
    }

    const startedAt = performance.now();
    try {
      const data = await requestSearch(params, controller.signal);
      if (seq !== requestSeq) return;
      const elapsed = Math.max(0, Math.round(performance.now() - startedAt));
      if (reset) {
        state.items = data.items;
      } else {
        const seen = new Set(state.items.map((item) => item.id));
        state.items = state.items.concat(data.items.filter((item) => {
          if (!item || !item.id || seen.has(item.id)) return false;
          seen.add(item.id);
          return true;
        }));
      }
      state.page = Number.isInteger(data.page) && data.page > 0 ? data.page : requestedPage;
      state.hasMore = Boolean(data.hasMore);
      state.nextCursor = typeof data.nextCursor === 'string' && data.nextCursor ? data.nextCursor : undefined;
      state.searchId = typeof data.searchId === 'string' && data.searchId ? data.searchId : state.searchId;
      state.elapsedMs = elapsed;
      state.error = null;
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      if (seq !== requestSeq) return;
      state.error = error && error.message ? error.message : '搜索请求失败，请稍后重试。';
    } finally {
      if (seq === requestSeq) {
        state.loading = false;
        state.loadingMore = false;
        paintControls();
        renderItems();
      }
    }
  }

  function syncDialogBodyLock() {
    const anyOpen = Array.from(document.querySelectorAll('dialog')).some((dialog) => dialog.open);
    document.body.classList.toggle('dialog-open', anyOpen);
  }

  async function fetchDetailData(path, signal) {
    const headers = { Accept: 'application/json' };
    const apiKey = readApiKey();
    if (apiKey) headers['X-API-Key'] = apiKey;
    let response;
    try {
      response = await fetch(API_PREFIX + path, { headers, signal, cache: 'no-store' });
    } catch (error) {
      if (error && error.name === 'AbortError') throw error;
      throw new Error('详情服务暂时连接不上，请确认 music-api-core 正在运行。');
    }
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error('详情服务返回了异常响应（HTTP ' + response.status + '）。');
    }
    if (!response.ok || !payload || payload.code !== 0) {
      throw new Error(payload && payload.message ? payload.message : '详情请求未完成（HTTP ' + response.status + '）。');
    }
    return payload.data;
  }

  function formatBytes(value) {
    const bytes = Number(value);
    if (!Number.isFinite(bytes) || bytes <= 0) return '—';
    if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
    if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return Math.round(bytes) + ' B';
  }

  const ENTITY_META = {
    song: { mark: 'TRACK DETAIL', kind: '歌曲详情', loading: '正在加载歌曲详情与歌词…' },
    artist: { mark: 'ARTIST PROFILE', kind: '歌手详情', loading: '正在加载歌手资料与作品…' },
    album: { mark: 'ALBUM DETAIL', kind: '专辑详情', loading: '正在加载专辑详情与歌曲…' },
  };

  function createEntityHero(coverUrl, name, extraClass = '') {
    const hero = create('div', 'entity-hero' + (extraClass ? ' ' + extraClass : ''));
    const cover = create('div', 'entity-cover');
    cover.append(createCover(coverUrl, name));
    hero.append(cover);
    const info = create('div', 'entity-info');
    hero.append(info);
    return { hero, info };
  }

  function createStats(entries) {
    const stats = create('dl', 'playlist-detail-stats');
    for (const [label, value] of entries) {
      const item = create('div');
      item.append(create('dt', '', label));
      item.append(create('dd', '', value));
      stats.append(item);
    }
    return stats;
  }

  function renderSongEntity(payload) {
    const song = payload.detail;
    const root = create('div');
    const { hero, info } = createEntityHero(song.coverUrl || (song.album && song.album.coverUrl), song.name || '♪');
    const mediaKicker = song.type === 'mv' ? 'QISHUI MV' : (song.type === 'video' ? 'QISHUI VIDEO' : 'QISHUI TRACK');
    info.append(create('p', 'dialog-kicker', mediaKicker));
    const title = create('h2', '', song.name || '未命名歌曲');
    title.id = 'entity-dialog-title';
    info.append(title);
    const artistNames = Array.isArray(song.artists) ? song.artists.map((artist) => artist && artist.name).filter(Boolean) : [];
    info.append(create('div', 'entity-artist-line', artistNames.length ? artistNames.join(' / ') : '未知歌手'));
    const mediaSubline = song.type === 'mv' ? 'MV 视频' : (song.type === 'video' ? '短视频' : ((song.album && song.album.name) || '未知专辑'));
    info.append(create('div', 'entity-subline', mediaSubline));
    const qualities = Array.isArray(song.quality) ? song.quality : [];
    if (qualities.length) {
      const chips = create('div', 'quality-chips');
      for (const item of qualities) {
        const chip = create('span', 'quality-chip', String(item.level) + (item.br ? ' ' + Math.round(item.br / 1000) + 'k' : ''));
        chips.append(chip);
      }
      info.append(chips);
    }
    info.append(createStats([
      ['时长', formatDuration(song.duration)],
      ['音质', String(qualities.length) + ' 档'],
      ['文件大小', formatBytes(song.size)],
      ['来源', 'QISHUI'],
    ]));
    root.append(hero);

    const urlSection = create('section', 'entity-section entity-url-section');
    const urlHead = create('div', 'entity-section-head');
    urlHead.append(create('h3', '', '播放链接'));
    if (payload.url && payload.url.quality) urlHead.append(create('span', '', '实际音质 ' + payload.url.quality));
    urlSection.append(urlHead);
    if (payload.url && typeof payload.url.url === 'string' && payload.url.url) {
      const urlBox = create('div', 'entity-url-box');
      const urlText = create('code', 'entity-url-value', payload.url.url);
      const copyButton = create('button', 'entity-url-copy', '复制链接');
      copyButton.type = 'button';
      copyButton.addEventListener('click', async () => {
        const copied = await copyText(payload.url.url);
        copyButton.textContent = copied ? '已复制' : '复制失败';
        setTimeout(() => { if (copyButton.isConnected) copyButton.textContent = '复制链接'; }, 1500);
      });
      urlBox.append(urlText, copyButton);
      urlSection.append(urlBox);
    } else if (payload.urlError) {
      urlSection.append(create('div', 'entity-empty', '播放链接获取失败：' + payload.urlError));
    } else {
      urlSection.append(create('div', 'entity-empty', '暂未取得这首歌的播放链接。'));
    }
    root.append(urlSection);

    if (song.album && song.album.id) {
      const section = create('section', 'entity-section');
      const head = create('div', 'entity-section-head');
      head.append(create('h3', '', '所属专辑'));
      section.append(head);
      const related = create('button', 'entity-related-card');
      related.type = 'button';
      related.append(createCover(song.album.coverUrl, song.album.name || '♪'));
      const body = create('div', 'entity-related-body');
      body.append(create('strong', '', song.album.name || '未知专辑'));
      body.append(create('small', '', '点击查看专辑详情与歌曲列表'));
      related.append(body);
      related.append(create('span', 'entity-related-go', '查看详情 →'));
      related.addEventListener('click', () => openEntityDialog('album', song.album));
      section.append(related);
      root.append(section);
    }

    const lyricSection = create('section', 'entity-section');
    const lyricHead = create('div', 'entity-section-head');
    lyricHead.append(create('h3', '', '歌词'));
    const lyric = payload.lyric || {};
    const lyricMode = entityDialog.lyricMode === 'lrc' ? 'lrc' : 'txt';
    const lyricText = typeof lyric[lyricMode] === 'string' ? lyric[lyricMode] : '';
    const lyricSwitch = create('div', 'lyric-switch');
    lyricSwitch.setAttribute('role', 'tablist');
    lyricSwitch.setAttribute('aria-label', '歌词格式');
    for (const [mode, label] of [['txt', 'TXT'], ['lrc', 'LRC']]) {
      const tab = create('button', 'lyric-tab' + (lyricMode === mode ? ' is-active' : ''), label);
      tab.type = 'button';
      tab.dataset.lyricMode = mode;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(lyricMode === mode));
      tab.addEventListener('click', () => {
        if (entityDialog.lyricMode === mode) return;
        entityDialog.lyricMode = mode;
        renderEntityDialog();
      });
      lyricSwitch.append(tab);
    }
    lyricHead.append(lyricSwitch);
    lyricSection.append(lyricHead);
    if (lyricText) {
      if (lyricMode === 'lrc') {
        const preview = create('div', 'lyric-preview');
        preview.append(create('pre', 'lyric-raw', lyricText));
        lyricSection.append(preview);
      } else {
        const lines = lyricText.split(/\r?\n/).filter((line) => line.trim());
        const preview = create('div', 'lyric-preview');
        for (const line of lines.slice(0, 120)) {
          const row = create('div', 'lyric-line');
          row.append(create('span', '', line));
          preview.append(row);
        }
        lyricSection.append(preview);
        if (lines.length > 120) lyricSection.append(create('p', 'entity-note', '弹窗仅预览前 120 行，完整歌词请调用歌词接口。'));
      }
    } else {
      lyricSection.append(create('div', 'entity-empty', song.type === 'mv' || song.type === 'video'
        ? 'MV / 视频没有歌词。'
        : '这首歌当前没有可显示的 ' + lyricMode.toUpperCase() + ' 歌词。'));
    }
    if (typeof lyric.translate === 'string' && lyric.translate) {
      const translation = create('div', 'lyric-translation');
      translation.append(create('strong', '', '翻译'));
      translation.append(create('p', '', lyric.translate));
      lyricSection.append(translation);
    }
    root.append(lyricSection);
    return root;
  }

  function renderArtistEntity(payload) {
    const artist = payload.detail;
    const root = create('div');
    const { hero, info } = createEntityHero(artist.avatarUrl, artist.name || '♪', 'entity-hero-artist');
    info.append(create('p', 'dialog-kicker', 'QISHUI ARTIST'));
    const title = create('h2', '', artist.name || '未知歌手');
    title.id = 'entity-dialog-title';
    info.append(title);
    const aliases = Array.isArray(artist.alias) ? artist.alias.filter(Boolean) : [];
    if (aliases.length) {
      const alias = create('div', 'entity-alias');
      for (const value of aliases) alias.append(create('span', '', value));
      info.append(alias);
    }
    info.append(createStats([
      ['粉丝', formatStat(artist.fansCount)],
      ['歌曲', formatStat(artist.songCount)],
      ['来源', 'QISHUI'],
    ]));
    const description = create('p', 'entity-description is-clamped', artist.briefDesc || '这位歌手暂未填写简介。');
    info.append(description);
    root.append(hero);

    const songs = payload.songs && Array.isArray(payload.songs.items) && payload.songs.items.length
      ? payload.songs.items
      : (Array.isArray(artist.hotSongs) ? artist.hotSongs : []);
    const songSection = create('section', 'entity-section');
    const songHead = create('div', 'entity-section-head');
    songHead.append(create('h3', '', '歌曲作品'));
    if (songs.length) songHead.append(create('span', '', '已加载 ' + songs.length + ' 首'));
    songSection.append(songHead);
    if (songs.length) {
      const list = create('div', 'playlist-song-list');
      for (const song of songs) list.append(buildSongCard(song));
      songSection.append(list);
    } else {
      songSection.append(create('div', 'entity-empty', '暂未取得这位歌手的歌曲。'));
    }
    root.append(songSection);

    const albums = payload.albums && Array.isArray(payload.albums.items) ? payload.albums.items : (artist.hotAlbums || []);
    if (albums.length) {
      const albumSection = create('section', 'entity-section');
      const albumHead = create('div', 'entity-section-head');
      albumHead.append(create('h3', '', '专辑作品'));
      albumHead.append(create('span', '', '已加载 ' + albums.length + ' 张'));
      albumSection.append(albumHead);
      const grid = create('div', 'result-list');
      grid.dataset.type = 'album';
      for (const album of albums) grid.append(buildAlbumCard(album));
      albumSection.append(grid);
      root.append(albumSection);
    }
    return root;
  }

  function renderAlbumEntity(payload) {
    const album = payload.detail;
    const root = create('div');
    const { hero, info } = createEntityHero(album.coverUrl, album.name || '♪');
    info.append(create('p', 'dialog-kicker', 'QISHUI ALBUM'));
    const title = create('h2', '', album.name || '未命名专辑');
    title.id = 'entity-dialog-title';
    info.append(title);
    const artists = Array.isArray(album.artists) ? album.artists.map((artist) => artist && artist.name).filter(Boolean) : [];
    info.append(create('div', 'entity-artist-line', artists.length ? artists.join(' / ') : '未知歌手'));
    if (album.company) info.append(create('div', 'entity-subline', album.company));
    const publishDate = formatDate(album.publishTime);
    info.append(createStats([
      ['歌曲', formatStat(album.songCount)],
      ['发行', publishDate ? publishDate.slice(0, 4) : '—'],
      ['唱片公司', album.company || '—'],
      ['来源', 'QISHUI'],
    ]));
    if (album.description) info.append(create('p', 'entity-description is-clamped', album.description));
    root.append(hero);

    const songs = album.songs && Array.isArray(album.songs.items) ? album.songs.items : [];
    const section = create('section', 'entity-section');
    const head = create('div', 'entity-section-head');
    head.append(create('h3', '', '专辑歌曲'));
    if (songs.length) head.append(create('span', '', '共 ' + songs.length + ' 首'));
    section.append(head);
    if (songs.length) {
      const list = create('div', 'playlist-song-list');
      for (const song of songs) list.append(buildSongCard(song));
      section.append(list);
    } else {
      section.append(create('div', 'entity-empty', '这张专辑当前没有可显示的歌曲。'));
    }
    root.append(section);
    return root;
  }

  function renderEntityDialog() {
    const hasDetail = Boolean(entityDialog.payload);
    entityModal.loading.hidden = !(entityDialog.loading && !hasDetail);
    entityModal.content.hidden = !hasDetail;
    entityModal.error.hidden = !entityDialog.error;
    entityModal.errorMessage.textContent = entityDialog.error || '';
    if (!hasDetail) return;
    const renderer = entityDialog.type === 'song' ? renderSongEntity
      : entityDialog.type === 'artist' ? renderArtistEntity
        : renderAlbumEntity;
    entityModal.content.replaceChildren(renderer(entityDialog.payload));
  }

  async function loadEntityDetail() {
    const { type, source } = entityDialog;
    if (!type || !source || !source.id) return;
    if (entityDialog.controller) entityDialog.controller.abort();
    const controller = new AbortController();
    entityDialog.controller = controller;
    const token = ++entityDialog.token;
    entityDialog.loading = true;
    entityDialog.payload = null;
    entityDialog.error = null;
    renderEntityDialog();
    const id = encodeURIComponent(source.id);
    try {
      let payload;
      if (type === 'song') {
        const mediaType = source.type === 'mv' || source.type === 'video' ? source.type : 'song';
        const mediaQuery = 'platform=qishui&type=' + encodeURIComponent(mediaType);
        const [detailResult, lyricResult, urlResult] = await Promise.allSettled([
          fetchDetailData('/songs/' + id + '?' + mediaQuery, controller.signal),
          mediaType === 'song'
            ? fetchDetailData('/songs/' + id + '/lyric?platform=qishui', controller.signal)
            : Promise.resolve(null),
          fetchDetailData('/songs/' + id + '/url?' + mediaQuery, controller.signal),
        ]);
        if (detailResult.status === 'rejected') throw detailResult.reason;
        payload = {
          detail: detailResult.value,
          lyric: lyricResult.status === 'fulfilled' ? lyricResult.value : null,
          url: urlResult.status === 'fulfilled' ? urlResult.value : null,
          urlError: urlResult.status === 'rejected'
            ? (urlResult.reason && urlResult.reason.message ? urlResult.reason.message : '播放链接获取失败')
            : null,
        };
      } else if (type === 'artist') {
        const [detailResult, albumsResult] = await Promise.allSettled([
          fetchDetailData('/artists/' + id + '?platform=qishui&all=true', controller.signal),
          fetchDetailData('/artists/' + id + '/albums?page=1&pageSize=30&platform=qishui', controller.signal),
        ]);
        if (detailResult.status === 'rejected') throw detailResult.reason;
        payload = {
          detail: detailResult.value,
          songs: detailResult.value && detailResult.value.songs ? detailResult.value.songs : null,
          albums: albumsResult.status === 'fulfilled' ? albumsResult.value : null,
        };
      } else {
        payload = { detail: await fetchDetailData('/albums/' + id + '?platform=qishui&all=true', controller.signal) };
      }
      if (token !== entityDialog.token) return;
      entityDialog.payload = payload;
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      if (token !== entityDialog.token) return;
      entityDialog.error = error && error.message ? error.message : '详情加载失败，请稍后重试。';
    } finally {
      if (token === entityDialog.token) {
        entityDialog.loading = false;
        renderEntityDialog();
      }
    }
  }

  function openEntityDialog(type, source) {
    if (!source || !source.id || !ENTITY_META[type]) return;
    entityDialog.type = type;
    entityDialog.source = source;
    entityDialog.payload = null;
    entityDialog.lyricMode = 'txt';
    entityDialog.error = null;
    entityDialog.loading = false;
    const meta = ENTITY_META[type];
    entityModal.mark.textContent = meta.mark;
    entityModal.kind.textContent = meta.kind;
    entityModal.loadingText.textContent = meta.loading;
    if (!entityModal.element.open) entityModal.element.showModal();
    syncDialogBodyLock();
    renderEntityDialog();
    void loadEntityDetail();
  }

  function finalizeEntityDialogClosed() {
    if (entityDialog.controller) entityDialog.controller.abort();
    entityDialog.controller = null;
    entityDialog.token++;
    entityDialog.loading = false;
    entityDialog.type = null;
    entityDialog.source = null;
    entityDialog.payload = null;
    syncDialogBodyLock();
  }

  function closeEntityDialog() {
    if (entityModal.element.open) {
      entityDialog.suppressNativeClose = true;
      entityModal.element.close();
    }
    finalizeEntityDialogClosed();
    syncDialogBodyLock();
  }

  function formatDate(timestamp) {
    if (!Number.isFinite(Number(timestamp))) return '';
    const date = new Date(Number(timestamp));
    if (Number.isNaN(date.getTime())) return '';
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  }

  function formatStat(value) {
    const count = Number(value);
    return Number.isFinite(count) && count >= 0 ? formatCount(count) : '—';
  }

  async function requestPlaylistDetail(id, page, signal) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(PLAYLIST_PAGE_SIZE),
      platform: 'qishui',
      all: 'true',
    });
    const headers = { Accept: 'application/json' };
    const apiKey = readApiKey();
    if (apiKey) headers['X-API-Key'] = apiKey;
    let response;
    try {
      response = await fetch(API_PREFIX + '/playlists/' + encodeURIComponent(id) + '?' + params.toString(), {
        headers,
        signal,
        cache: 'no-store',
      });
    } catch (error) {
      if (error && error.name === 'AbortError') throw error;
      throw new Error('歌单服务暂时连接不上，请确认 music-api-core 正在运行。');
    }
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error('歌单服务返回了异常响应（HTTP ' + response.status + '）。');
    }
    if (!response.ok || !payload || payload.code !== 0) {
      throw new Error(payload && payload.message ? payload.message : '歌单详情请求未完成（HTTP ' + response.status + '）。');
    }
    const data = payload.data;
    if (!data || !data.songs || !Array.isArray(data.songs.items)) {
      throw new Error('歌单详情返回的数据结构不完整。');
    }
    return data;
  }

  function renderPlaylistDialog() {
    const { detail, songs } = playlistDialog;
    modal.loading.hidden = !(playlistDialog.loading && !detail);
    modal.content.hidden = !detail;
    modal.error.hidden = !playlistDialog.error;
    modal.errorMessage.textContent = playlistDialog.error || '';
    if (!detail) return;

    modal.title.textContent = detail.name || (playlistDialog.source && playlistDialog.source.name) || '歌单详情';
    modal.cover.replaceChildren(createCover(detail.coverUrl, detail.name || '♪'));
    const creatorName = detail.creator && detail.creator.name ? detail.creator.name : '汽水音乐';
    modal.creatorAvatar.replaceChildren(createCover(detail.creator && detail.creator.avatarUrl, creatorName));
    modal.creator.textContent = creatorName;
    modal.description.textContent = detail.description || '这个歌单暂时没有简介。';
    modal.statTracks.textContent = formatStat(detail.trackCount);
    modal.statCollect.textContent = formatStat(detail.collectCount);
    modal.statShare.textContent = formatStat(detail.shareCount);
    modal.statComment.textContent = formatStat(detail.commentCount);
    const times = [];
    if (detail.createTime) times.push('创建于 ' + formatDate(detail.createTime));
    if (detail.updateTime) times.push('更新于 ' + formatDate(detail.updateTime));
    modal.times.textContent = times.join(' · ');
    modal.times.hidden = times.length === 0;

    const total = Number.isFinite(Number(detail.trackCount)) ? Number(detail.trackCount) : songs.length;
    const pageInfo = detail.songs || {};
    const hasMore = Boolean(pageInfo.hasMore);
    const hasCursor = Boolean(pageInfo.nextCursor);
    modal.loaded.textContent = '(' + songs.length + ' / ' + (hasMore ? total : songs.length) + ')';
    modal.summary.textContent = hasMore
      ? '已加载 ' + songs.length + ' 首 · 歌单共 ' + total + ' 首'
      : '已加载全部 ' + songs.length + ' 首可用歌曲' + (total > songs.length ? ' · 上游计数 ' + total : '');

    const fragment = document.createDocumentFragment();
    for (const song of songs) fragment.append(buildSongCard(song));
    modal.songs.replaceChildren(fragment);
    modal.empty.hidden = songs.length > 0;

    modal.more.hidden = !hasMore && songs.length === 0;
    modal.loadMore.hidden = !hasMore || !hasCursor;
    modal.loadMore.disabled = playlistDialog.loadingMore;
    modal.loadMore.setAttribute('aria-busy', String(playlistDialog.loadingMore));
    modal.loadMore.querySelector('span').textContent = playlistDialog.loadingMore ? '正在加载歌曲…' : '加载更多歌曲';
    modal.end.textContent = hasMore
      ? (hasCursor ? '下一页游标 ' + pageInfo.nextCursor : '上游仍有更多歌曲，但未返回下一页游标。')
      : '已加载当前歌单全部可用歌曲。';
  }

  async function loadPlaylistPage(page, reset) {
    if (!playlistDialog.source || !playlistDialog.source.id) return;
    if (!reset && playlistDialog.loadingMore) return;
    if (playlistDialog.controller) playlistDialog.controller.abort();
    const controller = new AbortController();
    playlistDialog.controller = controller;
    const token = ++playlistDialog.token;
    playlistDialog.retryPage = page;
    playlistDialog.error = null;
    if (reset) {
      playlistDialog.detail = null;
      playlistDialog.songs = [];
      playlistDialog.page = 1;
      playlistDialog.loading = true;
      playlistDialog.loadingMore = false;
    } else {
      playlistDialog.loading = false;
      playlistDialog.loadingMore = true;
    }
    renderPlaylistDialog();

    try {
      const data = await requestPlaylistDetail(playlistDialog.source.id, page, controller.signal);
      if (token !== playlistDialog.token) return;
      if (reset) {
        playlistDialog.detail = data;
        playlistDialog.songs = data.songs.items.slice();
      } else {
        const seen = new Set(playlistDialog.songs.map((song) => song.id));
        const extra = data.songs.items.filter((song) => {
          if (!song || !song.id || seen.has(song.id)) return false;
          seen.add(song.id);
          return true;
        });
        playlistDialog.songs = playlistDialog.songs.concat(extra);
        playlistDialog.detail = { ...data, songs: { ...data.songs, items: playlistDialog.songs } };
      }
      playlistDialog.page = Number.isInteger(data.songs.page) && data.songs.page > 0 ? data.songs.page : page;
      playlistDialog.error = null;
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      if (token !== playlistDialog.token) return;
      playlistDialog.error = error && error.message ? error.message : '歌单详情加载失败，请稍后重试。';
    } finally {
      if (token === playlistDialog.token) {
        playlistDialog.loading = false;
        playlistDialog.loadingMore = false;
        renderPlaylistDialog();
      }
    }
  }

  function openPlaylistDialog(playlist) {
    if (!playlist || !playlist.id) return;
    playlistDialog.source = playlist;
    playlistDialog.detail = null;
    playlistDialog.songs = [];
    playlistDialog.page = 1;
    playlistDialog.error = null;
    playlistDialog.loading = false;
    playlistDialog.loadingMore = false;
    modal.idInput.value = playlist.id;
    modal.idInput.setCustomValidity('');
    modal.title.textContent = playlist.name || '歌单详情';
    if (!modal.element.open) modal.element.showModal();
    syncDialogBodyLock();
    renderPlaylistDialog();
    void loadPlaylistPage(1, true);
  }

  function loadPlaylistById(id) {
    const playlistId = String(id || '').trim();
    if (!playlistId) return;
    playlistDialog.source = { id: playlistId };
    playlistDialog.detail = null;
    playlistDialog.songs = [];
    playlistDialog.page = 1;
    playlistDialog.error = null;
    playlistDialog.loading = false;
    playlistDialog.loadingMore = false;
    modal.idInput.value = playlistId;
    modal.title.textContent = '歌单 ' + playlistId;
    renderPlaylistDialog();
    void loadPlaylistPage(1, true);
  }

  function submitPlaylistId() {
    const playlistId = modal.idInput.value.trim();
    if (!playlistId) {
      modal.idInput.setCustomValidity('请输入歌单 ID。');
      modal.idInput.reportValidity();
      return;
    }
    if (!/^\d+$/.test(playlistId)) {
      modal.idInput.setCustomValidity('歌单 ID 应为数字。');
      modal.idInput.reportValidity();
      return;
    }
    modal.idInput.setCustomValidity('');
    loadPlaylistById(playlistId);
  }

  function handlePlaylistDialogClosed() {
    if (playlistDialog.controller) playlistDialog.controller.abort();
    playlistDialog.controller = null;
    playlistDialog.token++;
    playlistDialog.loading = false;
    playlistDialog.loadingMore = false;
    playlistDialog.source = null;
    syncDialogBodyLock();
  }

  function closePlaylistDialog() {
    if (modal.element.open) modal.element.close();
    else handlePlaylistDialogClosed();
    syncDialogBodyLock();
  }

  elements.form.addEventListener('submit', (event) => {
    event.preventDefault();
    const keyword = elements.input.value.trim();
    elements.input.value = keyword;
    state.keyword = keyword;
    void runSearch(true);
  });
  for (const tab of elements.tabs) {
    tab.addEventListener('click', () => {
      if (state.type === tab.dataset.type) return;
      const keyword = elements.input.value.trim();
      state.keyword = keyword;
      state.type = tab.dataset.type;
      paintControls();
      void runSearch(true);
    });
  }
  for (const button of elements.hot) {
    button.addEventListener('click', () => {
      elements.input.value = button.dataset.keyword || '';
      state.keyword = elements.input.value;
      void runSearch(true);
    });
  }
  elements.loadMore.addEventListener('click', () => {
    if (!state.loadingMore && !state.loading) void runSearch(false);
  });
  elements.retry.addEventListener('click', () => { void runSearch(true); });
  elements.emptyReset.addEventListener('click', () => {
    elements.input.value = '周杰伦';
    state.keyword = '周杰伦';
    state.type = 'song';
    paintControls();
    void runSearch(true);
  });
  elements.copy.addEventListener('click', async () => {
    const copied = await copyText(elements.preview.textContent || '');
    elements.copy.textContent = copied ? '已复制' : '复制失败';
    setTimeout(() => { if (elements.copy.isConnected) elements.copy.textContent = '复制'; }, 1500);
  });
  modal.close.addEventListener('click', closePlaylistDialog);
  modal.element.addEventListener('click', (event) => {
    if (event.target === modal.element) closePlaylistDialog();
  });
  modal.element.addEventListener('close', handlePlaylistDialogClosed);
  modal.element.addEventListener('cancel', () => {
    syncDialogBodyLock();
  });
  modal.retry.addEventListener('click', () => {
    const page = playlistDialog.retryPage || 1;
    void loadPlaylistPage(page, !playlistDialog.detail);
  });
  modal.loadMore.addEventListener('click', () => {
    if (!playlistDialog.loadingMore) void loadPlaylistPage(playlistDialog.page + 1, false);
  });
  modal.idForm.addEventListener('submit', (event) => {
    event.preventDefault();
    submitPlaylistId();
  });
  modal.idInput.addEventListener('input', () => {
    modal.idInput.setCustomValidity('');
  });
  entityModal.close.addEventListener('click', closeEntityDialog);
  entityModal.element.addEventListener('click', (event) => {
    if (event.target === entityModal.element) closeEntityDialog();
  });
  entityModal.element.addEventListener('close', () => {
    if (entityDialog.suppressNativeClose) {
      entityDialog.suppressNativeClose = false;
      syncDialogBodyLock();
      return;
    }
    finalizeEntityDialogClosed();
  });
  entityModal.element.addEventListener('cancel', () => {
    entityDialog.suppressNativeClose = true;
    finalizeEntityDialogClosed();
    syncDialogBodyLock();
  });
  entityModal.retry.addEventListener('click', () => {
    void loadEntityDetail();
  });

  const initial = new URLSearchParams(location.search);
  const initialKeyword = (initial.get('keyword') || '').trim() || '周杰伦';
  const initialType = initial.get('type');
  state.keyword = initialKeyword;
  state.type = Object.prototype.hasOwnProperty.call(TYPES, initialType) ? initialType : 'song';
  elements.input.value = initialKeyword;
  paintControls();
  void runSearch(true);
})();
