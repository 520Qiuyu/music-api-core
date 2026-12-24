(function () {
  'use strict';

  const docs = window.MUSIC_API_DOCS;
  const nav = document.getElementById('docs-nav');
  const article = document.getElementById('docs-article');
  const breadcrumb = document.getElementById('docs-breadcrumb');
  const pager = document.getElementById('docs-pager');
  const searchInput = document.getElementById('docs-search-input');
  const sidebarEmpty = document.getElementById('sidebar-empty');
  const statusLabels = { live: '已接入', skeleton: '骨架', page: '页面' };
  const statusNotes = {
    live: {
      icon: '✓',
      text: '该路由已在本地服务中接入，可直接调用。汽水音乐已完整接入认证与搜索（platform=qishui）；其余平台与内容能力会随 Provider 实现逐步开放。',
    },
    skeleton: {
      icon: '◌',
      text: '路由、参数校验与统一响应已经注册；对应 Provider 的业务实现仍为骨架，调用会返回 HTTP 501 与错误码 1000（Not implemented）。',
    },
    page: {
      icon: '↗',
      text: '这是由 Koa 直接托管的 HTML 页面，可以在浏览器中打开并交互。',
    },
  };
  const methodClasses = { GET: 'method-get', POST: 'method-post', PAGE: 'method-page' };
  let activeId = '';
  let sidebarLinks = [];
  let sidebarGroups = [];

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

  function bindCopy(button, text) {
    const original = button.dataset.label || button.textContent;
    button.dataset.label = original;
    button.addEventListener('click', async () => {
      const copied = await copyText(text);
      button.textContent = copied ? '已复制' : '复制失败';
      setTimeout(() => { if (button.isConnected) button.textContent = original; }, 1500);
    });
  }

  function fullUrl(route) {
    if (route.absoluteUrl) return route.absoluteUrl;
    if (route.method === 'PAGE') return 'http://localhost:3000' + route.path;
    return docs.apiBase + (route.sample || '');
  }

  function exampleText(route) {
    const url = fullUrl(route);
    if (route.method === 'PAGE') {
      return '浏览器地址：\n' + url;
    }
    if (route.method === 'GET') {
      return 'curl "' + url + '"';
    }
    const body = JSON.stringify(route.body || {}, null, 2);
    return 'curl -X POST "' + url + '" \\\n  -H "Content-Type: application/json" \\\n  -d \'' + body + '\'';
  }

  function responseText(route) {
    if (route.method === 'PAGE') return route.returns || 'HTML 页面';
    if (route.status === 'skeleton') {
      return '{\n  "code": 1000,\n  "message": "Not implemented"\n}';
    }
    return '{\n  "code": 0,\n  "message": "ok",\n  "data": { ... }\n}';
  }

  function renderSidebar() {
    const fragment = document.createDocumentFragment();
    for (const group of docs.groups) {
      const groupNode = create('section', 'nav-group');
      groupNode.dataset.navGroup = group.id;
      const heading = create('div', 'nav-group-head');
      heading.append(create('span', '', group.short));
      heading.append(create('small', '', String(group.items.length).padStart(2, '0')));
      groupNode.append(heading);
      const items = create('div', 'nav-items');
      for (const route of group.items) {
        const link = create('a', 'nav-item');
        link.href = './index.html?route=' + encodeURIComponent(route.id);
        link.dataset.navRoute = route.id;
        link.append(create('span', 'nav-method ' + (methodClasses[route.method] || 'method-get'), route.method));
        link.append(create('span', 'nav-title', route.title));
        items.append(link);
      }
      groupNode.append(items);
      fragment.append(groupNode);
    }
    nav.replaceChildren(fragment);
    sidebarLinks = Array.from(nav.querySelectorAll('[data-nav-route]'));
    sidebarGroups = Array.from(nav.querySelectorAll('[data-nav-group]'));
  }

  function applySidebarFilter() {
    const needle = (searchInput.value || '').trim().toLowerCase();
    let total = 0;
    for (const link of sidebarLinks) {
      const route = docs.routes.find((item) => item.id === link.dataset.navRoute);
      const match = !needle || [route.title, route.path, route.method, route.groupTitle]
        .some((value) => String(value || '').toLowerCase().includes(needle));
      link.hidden = !match;
      if (match) total++;
    }
    for (const groupNode of sidebarGroups) {
      const visible = Array.from(groupNode.querySelectorAll('[data-nav-route]')).some((link) => !link.hidden);
      groupNode.hidden = !visible;
    }
    sidebarEmpty.hidden = total > 0;
  }

  function appendSectionHeader(section, index, title, english) {
    const head = create('div', 'doc-section-head');
    head.append(create('span', 'doc-section-index', index));
    head.append(create('h3', '', title));
    head.append(create('small', '', english));
    section.append(head);
  }

  function buildParams(route) {
    const section = create('section', 'doc-section');
    appendSectionHeader(section, '01', '请求参数', 'PARAMETERS');
    if (!route.params || route.params.length === 0) {
      section.append(create('div', 'doc-no-params', '此路由无需请求参数。'));
      return section;
    }
    const wrap = create('div', 'param-table-wrap');
    const table = create('table', 'param-table');
    const thead = create('thead');
    const headRow = create('tr');
    for (const label of ['参数', '位置', '必填', '说明']) headRow.append(create('th', '', label));
    thead.append(headRow);
    const tbody = create('tbody');
    for (const param of route.params) {
      const row = create('tr');
      row.append(create('td', 'param-name', param.name));
      const locationCell = create('td');
      locationCell.append(create('span', 'param-location loc-' + param.in, param.in));
      row.append(locationCell);
      const requiredCell = create('td');
      requiredCell.append(create('span', 'param-required ' + (param.required ? 'is-required' : ''), param.required ? '必填' : '可选'));
      row.append(requiredCell);
      row.append(create('td', 'param-desc', param.description));
      tbody.append(row);
    }
    table.append(thead, tbody);
    wrap.append(table);
    section.append(wrap);
    return section;
  }

  function buildExample(route) {
    const section = create('section', 'doc-section');
    appendSectionHeader(section, '02', route.method === 'PAGE' ? '访问方式' : '调用示例', 'EXAMPLE');
    const block = create('div', 'doc-code-block');
    const head = create('div', 'doc-code-head');
    head.append(create('span', '', route.method === 'PAGE' ? 'BROWSER' : 'cURL'));
    const copy = create('button', 'copy-inline', '复制');
    copy.type = 'button';
    bindCopy(copy, exampleText(route));
    head.append(copy);
    block.append(head);
    const pre = create('pre');
    pre.append(create('code', '', exampleText(route)));
    block.append(pre);
    section.append(block);
    section.append(create('p', 'doc-hint', route.status === 'live'
      ? '若服务端启用了 API_KEYS，请在请求中附加 X-API-Key 请求头。'
      : route.status === 'skeleton'
        ? '示例地址可以直接访问，用于确认路由存在；当前会收到骨架阶段的 Not implemented 响应。'
        : '页面地址由本地 Koa 服务直接返回，资源使用相对路径加载。'));
    return section;
  }

  function buildResponse(route) {
    const section = create('section', 'doc-section');
    appendSectionHeader(section, '03', '返回说明', 'RESPONSE');
    const returns = create('div', 'doc-return-line');
    returns.append(create('span', '', '返回'));
    returns.append(create('code', '', route.returns || ''));
    section.append(returns);
    const block = create('div', 'doc-code-block');
    const head = create('div', 'doc-code-head');
    head.append(create('span', '', route.status === 'skeleton' ? 'CURRENT RESPONSE' : route.method === 'PAGE' ? 'CONTENT' : 'JSON ENVELOPE'));
    const copy = create('button', 'copy-inline', '复制');
    copy.type = 'button';
    bindCopy(copy, responseText(route));
    head.append(copy);
    block.append(head);
    const pre = create('pre');
    pre.append(create('code', '', responseText(route)));
    block.append(pre);
    section.append(block);
    return section;
  }

  function renderPager(route) {
    const index = docs.routes.findIndex((item) => item.id === route.id);
    const previous = index > 0 ? docs.routes[index - 1] : null;
    const next = index < docs.routes.length - 1 ? docs.routes[index + 1] : null;
    const fragment = document.createDocumentFragment();
    if (previous) {
      const link = create('a', 'pager-link pager-prev');
      link.href = './index.html?route=' + encodeURIComponent(previous.id);
      link.append(create('small', '', '← 上一篇'));
      link.append(create('strong', '', previous.title));
      fragment.append(link);
    } else {
      fragment.append(create('span', 'pager-spacer'));
    }
    if (next) {
      const link = create('a', 'pager-link pager-next');
      link.href = './index.html?route=' + encodeURIComponent(next.id);
      link.append(create('small', '', '下一篇 →'));
      link.append(create('strong', '', next.title));
      fragment.append(link);
    } else {
      fragment.append(create('span', 'pager-spacer'));
    }
    pager.replaceChildren(fragment);
  }

  function renderArticle(route) {
    document.title = route.title + ' · 接口文档 · Music API Core';
    activeId = route.id;
    for (const link of sidebarLinks) {
      const selected = link.dataset.navRoute === route.id;
      link.classList.toggle('is-active', selected);
      if (selected) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }

    breadcrumb.replaceChildren(
      create('a', '', '文档首页'),
      create('span', '', '/'),
      create('a', '', '接口文档'),
      create('span', '', '/'),
      create('strong', '', route.title),
    );
    breadcrumb.children[0].href = '../home.html';
    breadcrumb.children[2].href = './index.html?route=' + encodeURIComponent(docs.defaultRoute);

    const fragment = document.createDocumentFragment();
    const hero = create('header', 'doc-hero');
    const heroTop = create('div', 'doc-hero-top');
    heroTop.append(create('span', 'doc-group-label', route.groupTitle.toUpperCase()));
    heroTop.append(create('span', 'status-pill status-' + route.status, statusLabels[route.status] || route.status));
    hero.append(heroTop);
    hero.append(create('h2', 'doc-title', route.title));

    const endpoint = create('div', 'doc-endpoint');
    endpoint.append(create('span', 'method-badge ' + (methodClasses[route.method] || 'method-get'), route.method));
    endpoint.append(create('code', '', route.path));
    const copyEndpoint = create('button', 'copy-inline', '复制地址');
    copyEndpoint.type = 'button';
    bindCopy(copyEndpoint, fullUrl(route));
    endpoint.append(copyEndpoint);
    hero.append(endpoint);
    hero.append(create('p', 'doc-summary', route.summary));

    const actionRow = create('div', 'doc-actions');
    if (route.method === 'PAGE') {
      const open = create('a', 'button button-primary', '打开' + route.title + ' ↗');
      open.href = route.pageHref || route.path;
      actionRow.append(open);
    } else if (route.status === 'live') {
      if (route.actionHref) {
        const action = create('a', 'button button-primary', route.actionText || '打开页面 →');
        action.href = route.actionHref;
        actionRow.append(action);
      } else if (route.method === 'GET') {
        const open = create('a', 'button button-primary', '打开接口 ↗');
        open.href = fullUrl(route);
        open.target = '_blank';
        open.rel = 'noopener';
        actionRow.append(open);
      }
    } else {
      actionRow.append(create('span', 'doc-disabled-action', '◌ 骨架阶段 · 暂无在线响应'));
    }
    if (actionRow.childNodes.length) hero.append(actionRow);
    fragment.append(hero);

    const noteInfo = statusNotes[route.status] || statusNotes.skeleton;
    const note = create('div', 'doc-status-note note-' + route.status);
    note.append(create('span', '', noteInfo.icon));
    note.append(create('p', '', noteInfo.text));
    fragment.append(note);

    const sections = create('div', 'doc-sections');
    sections.append(buildParams(route), buildExample(route), buildResponse(route));
    fragment.append(sections);
    article.replaceChildren(fragment);
    renderPager(route);
  }

  function selectRoute(routeId, push) {
    const route = docs.routes.find((item) => item.id === routeId) || docs.routes.find((item) => item.id === docs.defaultRoute) || docs.routes[0];
    if (!route) return;
    if (push) {
      const url = './index.html?route=' + encodeURIComponent(route.id);
      history.pushState({ route: route.id }, '', url);
    }
    activeId = route.id;
    renderArticle(route);
    const activeLink = sidebarLinks.find((link) => link.dataset.navRoute === route.id);
    if (activeLink && push) activeLink.scrollIntoView({ block: 'nearest' });
  }

  if (!docs || !Array.isArray(docs.routes) || docs.routes.length === 0) {
    article.replaceChildren(create('div', 'docs-loading', '接口目录载入失败，请刷新页面重试。'));
    return;
  }

  document.getElementById('sidebar-route-count').textContent = String(docs.routes.length);
  document.getElementById('sidebar-api-base').textContent = docs.apiBase;
  renderSidebar();

  nav.addEventListener('click', (event) => {
    const link = event.target.closest('[data-nav-route]');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectRoute(link.dataset.navRoute, true);
  });
  pager.addEventListener('click', (event) => {
    const link = event.target.closest('.pager-link');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const id = new URL(link.href, location.href).searchParams.get('route');
    if (id) selectRoute(id, true);
  });
  searchInput.addEventListener('input', applySidebarFilter);
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    event.preventDefault();
    searchInput.focus();
  });
  const copyBase = document.getElementById('sidebar-copy-base');
  bindCopy(copyBase, docs.apiBase);
  window.addEventListener('popstate', () => {
    selectRoute(new URLSearchParams(location.search).get('route') || docs.defaultRoute, false);
  });

  const initialRoute = new URLSearchParams(location.search).get('route') || docs.defaultRoute;
  selectRoute(initialRoute, false);
  applySidebarFilter();
})();
