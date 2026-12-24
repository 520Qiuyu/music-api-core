(function () {
  'use strict';

  const DEFAULT_API_PREFIX = 'http://localhost:3000/api/v1';
  const API_PREFIX = (document.documentElement.dataset.apiPrefix || DEFAULT_API_PREFIX).replace(/\/+$/, '');
  const PAGE_SIZE = 20;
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
    const card = create('article', 'result-card song-card');
    const artists = Array.isArray(song.artists) ? song.artists.map((artist) => artist && artist.name).filter(Boolean) : [];
    card.append(createCover(song.coverUrl || (song.album && song.album.coverUrl), song.name || '♪'));

    const body = create('div', 'song-body');
    body.append(create('div', 'song-title', song.name || '未命名歌曲'));
    body.append(create('div', 'song-artists', artists.length ? artists.join(' / ') : '未知歌手'));
    const meta = create('div', 'song-meta');
    meta.append(create('span', 'source-tag', 'QISHUI'));
    meta.append(create('span', 'song-album', (song.album && song.album.name) || '未知专辑'));
    meta.append(create('span', 'song-duration', formatDuration(song.duration)));
    body.append(meta);
    card.append(body);
    return card;
  }

  function buildPlaylistCard(playlist) {
    const card = create('article', 'result-card media-card');
    card.append(createCover(playlist.coverUrl, playlist.name || '♪'));
    const body = create('div', 'media-body');
    body.append(create('div', 'media-title', playlist.name || '未命名歌单'));
    const creator = playlist.creator && playlist.creator.name ? '创建者 · ' + playlist.creator.name : '汽水音乐歌单';
    body.append(create('div', 'media-sub', creator));
    if (playlist.description) body.append(create('div', 'media-desc', playlist.description));
    const foot = create('div', 'media-foot');
    foot.append(create('span', '', (Number(playlist.trackCount) || 0) + ' 首歌曲'));
    foot.append(create('span', '', 'QISHUI'));
    body.append(foot);
    card.append(body);
    return card;
  }

  function buildAlbumCard(album) {
    const card = create('article', 'result-card media-card');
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
    const card = create('article', 'result-card artist-card');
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

  const initial = new URLSearchParams(location.search);
  const initialKeyword = (initial.get('keyword') || '').trim() || '周杰伦';
  const initialType = initial.get('type');
  state.keyword = initialKeyword;
  state.type = Object.prototype.hasOwnProperty.call(TYPES, initialType) ? initialType : 'song';
  elements.input.value = initialKeyword;
  paintControls();
  void runSearch(true);
})();
