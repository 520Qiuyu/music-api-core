(function () {
  'use strict';

  const docs = window.MUSIC_API_DOCS;
  const list = document.getElementById('route-list');
  const empty = document.getElementById('route-empty');
  const resultCount = document.getElementById('route-result-count');
  const searchInput = document.getElementById('route-search-input');
  const filterButtons = Array.from(document.querySelectorAll('[data-group]'));
  const statusLabels = { live: '已接入', skeleton: '骨架', page: '页面' };
  const methodClasses = { GET: 'method-get', POST: 'method-post', PAGE: 'method-page' };
  let activeGroup = 'all';
  let keyword = '';

  function create(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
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

  if (!docs || !Array.isArray(docs.routes)) {
    resultCount.textContent = '路由索引载入失败，请刷新页面重试。';
    return;
  }

  const { routes, groups } = docs;
  const apiRoutes = routes.filter((route) => route.method !== 'PAGE');
  const liveRoutes = apiRoutes.filter((route) => route.status === 'live');
  document.getElementById('stat-api-routes').textContent = String(apiRoutes.length);
  document.getElementById('stat-live-routes').textContent = String(liveRoutes.length);
  document.getElementById('stat-doc-entries').textContent = String(routes.length);
  document.getElementById('api-origin-text').textContent = docs.apiBase;

  const counts = { all: routes.length };
  for (const group of groups) counts[group.id] = group.items.length;
  for (const [key, value] of Object.entries(counts)) {
    const node = document.querySelector('[data-count="' + key + '"]');
    if (node) node.textContent = String(value);
  }

  function render() {
    const needle = keyword.trim().toLowerCase();
    const filtered = routes.filter((route) => {
      if (activeGroup !== 'all' && route.group !== activeGroup) return false;
      if (!needle) return true;
      return [route.title, route.path, route.summary, route.method, route.groupTitle]
        .some((value) => String(value || '').toLowerCase().includes(needle));
    });

    const fragment = document.createDocumentFragment();
    for (const route of filtered) {
      const card = create('a', 'route-card');
      card.href = './docs/index.html?route=' + encodeURIComponent(route.id);
      card.dataset.route = route.id;

      const top = create('div', 'route-card-top');
      top.append(
        create('span', 'method-badge ' + (methodClasses[route.method] || 'method-get'), route.method),
        create('span', 'status-pill status-' + route.status, statusLabels[route.status] || route.status),
      );
      card.append(top);
      card.append(create('code', 'route-card-path', route.path));
      card.append(create('h3', '', route.title));
      card.append(create('p', '', route.summary));

      const foot = create('div', 'route-card-foot');
      foot.append(create('span', '', route.groupTitle));
      const go = create('span', 'route-card-go', '查看文档 ');
      go.append(create('i', '', '→'));
      foot.append(go);
      card.append(foot);
      fragment.append(card);
    }
    list.replaceChildren(fragment);
    empty.hidden = filtered.length > 0;

    const group = groups.find((entry) => entry.id === activeGroup);
    resultCount.textContent = '显示 ' + filtered.length + ' / ' + routes.length + ' 个路由'
      + ' · ' + (group ? group.title : '全部模块')
      + (needle ? ' · 搜索“' + keyword.trim() + '”' : '');
  }

  for (const button of filterButtons) {
    button.addEventListener('click', () => {
      activeGroup = button.dataset.group || 'all';
      for (const candidate of filterButtons) {
        const selected = candidate === button;
        candidate.classList.toggle('is-active', selected);
        candidate.setAttribute('aria-pressed', String(selected));
      }
      render();
    });
  }
  searchInput.addEventListener('input', () => {
    keyword = searchInput.value || '';
    render();
  });
  document.getElementById('reset-route-filter').addEventListener('click', () => {
    activeGroup = 'all';
    keyword = '';
    searchInput.value = '';
    for (const candidate of filterButtons) {
      const selected = candidate.dataset.group === 'all';
      candidate.classList.toggle('is-active', selected);
      candidate.setAttribute('aria-pressed', String(selected));
    }
    render();
    searchInput.focus();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    event.preventDefault();
    searchInput.focus();
  });
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      searchInput.value = '';
      keyword = '';
      render();
      searchInput.blur();
    }
  });

  const copyButton = document.getElementById('copy-origin');
  copyButton.addEventListener('click', async () => {
    const copied = await copyText(docs.apiBase);
    copyButton.textContent = copied ? '已复制' : '复制失败';
    setTimeout(() => { if (copyButton.isConnected) copyButton.textContent = '复制'; }, 1600);
  });

  render();
})();
