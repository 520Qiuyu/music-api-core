import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/server/app.js';
import { createServices, type Services } from '../../src/services/index.js';
import { loadConfig } from '../../src/config/index.js';
import { createLogger } from '../../src/infra/logger.js';
import type { SearchRequest } from '../../src/types/index.js';

function buildApp() {
  const config = loadConfig({
    ...process.env,
    API_KEYS: '',
    PROVIDER: 'netease',
  } as NodeJS.ProcessEnv);
  const services = createServices({ provider: 'netease', logger: createLogger('silent') });
  return createApp({ services, config });
}

describe('HTTP 服务骨架', () => {
  it('GET /health 返回 ok', async () => {
    const app = buildApp();
    const res = await request(app.callback()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.code).toBe(0);
    expect(res.body.data).toEqual({ status: 'ok' });
  });

  it('GET /api/v1/platforms 返回四个平台', async () => {
    const app = buildApp();
    const res = await request(app.callback()).get('/api/v1/platforms');
    expect(res.status).toBe(200);
    expect(res.body.code).toBe(0);
    expect(res.body.data).toEqual(['qq', 'qishui', 'kugou', 'netease']);
  });

  it('GET /api/v1/auth/methods 返回各平台鉴权方式', async () => {
    const app = buildApp();
    const res = await request(app.callback()).get('/api/v1/auth/methods');
    expect(res.status).toBe(200);
    expect(res.body.code).toBe(0);
    const platforms = res.body.data.map((p: { platform: string }) => p.platform);
    expect(platforms).toEqual(['qq', 'qishui', 'kugou', 'netease']);
  });

  it('未实现接口返回业务码 1000 且消息含 Not implemented', async () => {
    const app = buildApp();
    const res = await request(app.callback()).get('/api/v1/songs/123');
    expect(res.body.code).toBe(1000);
    expect(res.body.message).toContain('Not implemented');
  });

  it('GET / 直接返回文档首页，/home.html 与 /index.html 同样可访问', async () => {
    const app = buildApp();
    for (const route of ['/', '/home.html', '/index.html']) {
      const res = await request(app.callback()).get(route);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.text).toContain('<title>Music API Core · 文档首页</title>');
      expect(res.text).toContain('href="./shared/site.css"');
      expect(res.text).toContain('href="./home/home.css"');
      expect(res.text).toContain('src="./docs/data.js"');
      expect(res.text).toContain('src="./home/home.js"');
      expect(res.text).toContain('href="./login.html"');
      expect(res.text).toContain('href="./docs/"');
      expect(res.text).toContain('href="./search/"');
    }
  });

  it('GET /docs/ 返回 docs 模块里的接口文档页，数据与脚本从模块目录部署', async () => {
    const app = buildApp();
    for (const route of ['/docs/', '/docs/index.html', '/docs', '/docs.html']) {
      const page = await request(app.callback()).get(route);
      expect(page.status).toBe(200);
      expect(page.headers['content-type']).toContain('text/html');
      expect(page.text).toContain('<title>接口文档 · Music API Core</title>');
      expect(page.text).toContain('href="../shared/site.css"');
      expect(page.text).toContain('href="./docs.css"');
      expect(page.text).toContain('src="./data.js"');
      expect(page.text).toContain('src="./docs.js"');
      if (route === '/docs.html' || route === '/docs') expect(page.text).toContain('<base href="/docs/">');
    }

    const data = await request(app.callback()).get('/docs/data.js');
    expect(data.status).toBe(200);
    expect(data.headers['content-type']).toContain('javascript');
    expect(data.text).toContain("id: 'page-login'");
    expect(data.text).toContain("path: '/login.html'");
    expect(data.text).toContain("id: 'auth-qr-poll'");
    expect(data.text).toContain("id: 'page-search'");
    expect(data.text).toContain("id: 'album-songs'");

    const script = await request(app.callback()).get('/docs/docs.js');
    expect(script.status).toBe(200);
    expect(script.text).toContain('renderSidebar');
    expect(script.text).toContain('selectRoute');
  });

  it('首页与文档页的 CSS、JS 静态资源全部由后端返回', async () => {
    const app = buildApp();
    const assets: Array<[string, string, string]> = [
      ['/shared/site.css', 'text/css', '.site-header'],
      ['/home/home.css', 'text/css', '.route-grid'],
      ['/home/home.js', 'javascript', 'route-list'],
      ['/docs/docs.css', 'text/css', '.docs-layout'],
      ['/docs/docs.js', 'javascript', 'buildExample'],
      ['/docs/data.js', 'javascript', 'MUSIC_API_DOCS'],
      ['/search/search.css', 'text/css', '.result-list'],
      ['/search/search.js', 'javascript', "API_PREFIX + '/search?'"],
    ];
    for (const [route, type, marker] of assets) {
      const res = await request(app.callback()).get(route);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain(type);
      expect(res.text).toContain(marker);
      expect(res.headers['cache-control']).toBe('no-cache');
    }
  });

  it('GET /login.html 返回登录页，并通过 base 让相对资源指向 /login/', async () => {
    const app = buildApp();
    const res = await request(app.callback()).get('/login.html');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('<base href="/login/">');
    expect(res.text).toContain('src="./index.js"');
    expect(res.text).toContain('href="./style.css"');
    expect(res.text).not.toContain('http-equiv="refresh"');
    expect(res.text).toContain('data-api-prefix="http://localhost:3000/api/v1"');
    const style = await request(app.callback()).get('/login/style.css');
    expect(style.status).toBe(200);
    expect(style.headers['content-type']).toContain('text/css');
  });

  it('GET /search/ 返回汽水音乐搜索示例，兼容入口与静态资源均由后端返回', async () => {
    const app = buildApp();
    for (const route of ['/search/', '/search/index.html', '/search', '/search.html']) {
      const page = await request(app.callback()).get(route);
      expect(page.status).toBe(200);
      expect(page.headers['content-type']).toContain('text/html');
      expect(page.text).toContain('<title>搜索示例 · Music API Core</title>');
      expect(page.text).toContain('href="../shared/site.css"');
      expect(page.text).toContain('href="./search.css"');
      expect(page.text).toContain('src="./search.js"');
      expect(page.text).toContain('data-api-prefix="http://localhost:3000/api/v1"');
      expect(page.text).toContain('id="playlist-dialog"');
      expect(page.text).toContain('id="playlist-song-list"');
      if (route === '/search' || route === '/search.html') expect(page.text).toContain('<base href="/search/">');
    }
    const script = await request(app.callback()).get('/search/search.js');
    expect(script.status).toBe(200);
    expect(script.text).toContain("platform', 'qishui'");
    expect(script.text).toContain('nextCursor');
    expect(script.text).toContain('load-more');
    expect(script.text).toContain("API_PREFIX + '/playlists/'");
    expect(script.text).toContain('openPlaylistDialog');
    const csp = (await request(app.callback()).get('/search/')).headers['content-security-policy'];
    expect(csp).toContain("img-src 'self' data: https:");
  });

  it('登录页面使用相对资源与完整 API 地址，可直接打开 HTML', async () => {
    const app = buildApp();
    const res = await request(app.callback()).get('/login');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('data-api-prefix="http://localhost:3000/api/v1"');
    expect(res.text).not.toContain('__API_PREFIX__');
    expect(res.text.match(/role="tab"/g)).toHaveLength(4);
    for (const platform of ['qishui', 'netease', 'qq', 'kugou']) {
      expect(res.text).toContain(`id="tab-${platform}"`);
    }
    expect(res.text).toContain('汽水音乐');
    expect(res.text).toContain('src="./index.js"');
    expect(res.text).toContain('href="./style.css"');
    expect(res.text).not.toContain('src="/login/index.js"');
    expect(res.text).not.toContain('href="/login/style.css"');
  });

  it('GET /login/index.js 与 /login/style.css 同源可访问', async () => {
    const app = buildApp();
    const script = await request(app.callback()).get('/login/index.js');
    expect(script.status).toBe(200);
    expect(script.headers['content-type']).toContain('javascript');
    expect(script.text).toContain('/auth/login/qrcode');
    expect(script.text).toContain('AbortController');
    expect(script.text).toContain('DEFAULT_API_PREFIX = "/api/v1"');
    const style = await request(app.callback()).get('/login/style.css');
    expect(style.status).toBe(200);
    expect(style.headers['content-type']).toContain('text/css');
    expect(style.text).toContain('.platform-tabs');
  });

  it('登录页面保持公开，API Key 开启时接口仍要求凭据', async () => {
    const config = loadConfig({
      ...process.env,
      API_KEYS: 'browser-test-key',
      PROVIDER: 'qishui',
    } as NodeJS.ProcessEnv);
    const services = createServices({ provider: 'qishui', logger: createLogger('silent') });
    const app = createApp({ services, config });
    const page = await request(app.callback()).get('/login');
    expect(page.status).toBe(200);
    const home = await request(app.callback()).get('/');
    expect(home.status).toBe(200);
    const docsPage = await request(app.callback()).get('/docs.html');
    expect(docsPage.status).toBe(200);
    const api = await request(app.callback()).get('/api/v1/auth/state?platform=qishui');
    expect(api.status).toBe(401);
    const withKey = await request(app.callback())
      .get('/api/v1/auth/state?platform=qishui')
      .set('X-API-Key', 'browser-test-key');
    expect(withKey.status).toBe(200);
    expect(withKey.body.data).toMatchObject({ platform: 'qishui', loggedIn: false });
  });

  it('允许 file:// 页面跨域预检与请求登录接口', async () => {
    const app = buildApp();
    const preflight = await request(app.callback())
      .options('/api/v1/auth/login/qrcode')
      .set('Origin', 'null')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');
    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('*');
    expect(preflight.headers['access-control-allow-methods']).toContain('POST');
    expect(preflight.headers['access-control-allow-headers']).toContain('Content-Type');
  });

  it('POST /api/v1/auth/logout 返回上游注销确认结果，本地无会话时为未尝试', async () => {
    const app = buildApp();
    const res = await request(app.callback())
      .post('/api/v1/auth/logout')
      .send({ platform: 'qishui' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      code: 0,
      message: 'ok',
      data: { attempted: false, succeeded: false },
    });
  });

  it('所有搜索路由只调用统一的 SearchService.search，并按 type 传参', async () => {
    const search = vi.fn(async (req: SearchRequest) => ({
      items: [],
      total: 0,
      page: req.page ?? 1,
      pageSize: req.pageSize ?? 30,
      hasMore: false,
    }));
    const base = createServices({ provider: 'qishui', logger: createLogger('silent') });
    const services = { ...base, search: { search } } as unknown as Services;
    const config = loadConfig({
      ...process.env,
      API_KEYS: '',
      PROVIDER: 'qishui',
    } as NodeJS.ProcessEnv);
    const app = createApp({ services, config });

    const main = await request(app.callback())
      .get('/api/v1/search')
      .query({
        keyword: '周杰伦',
        type: 'playlist',
        page: '2',
        pageSize: '10',
        platform: 'qishui',
        cursor: '20',
        searchId: 'search-session-1',
      });
    expect(main.status).toBe(200);
    expect(main.body).toMatchObject({ code: 0, message: 'ok', data: { page: 2, pageSize: 10 } });
    expect(search).toHaveBeenCalledWith({
      keyword: '周杰伦',
      type: 'playlist',
      page: 2,
      pageSize: 10,
      platform: 'qishui',
      cursor: '20',
      searchId: 'search-session-1',
    });

    const aliases = [
      ['songs', 'song'],
      ['playlists', 'playlist'],
      ['artists', 'artist'],
      ['albums', 'album'],
    ] as const;
    for (const [path, type] of aliases) {
      search.mockClear();
      const res = await request(app.callback())
        .get(`/api/v1/search/${path}`)
        .query({ keyword: 'jay', platform: 'qishui', pageSize: '5' });
      expect(res.status).toBe(200);
      expect(search).toHaveBeenCalledTimes(1);
      expect(search).toHaveBeenCalledWith({
        keyword: 'jay',
        type,
        page: 1,
        pageSize: 5,
        platform: 'qishui',
      });
    }

    const invalid = await request(app.callback()).get('/api/v1/search?type=song');
    expect(invalid.status).toBe(400);
    await base.close();
  });

  it('GET /playlists/:id 返回歌单信息与歌曲列表，独立 /songs 路由已移除', async () => {
    const detail = {
      id: 'playlist-1',
      name: '测试歌单',
      coverUrl: 'https://img.example/cover.jpg',
      trackCount: 1,
      creator: { id: 'owner-1', name: '创建者' },
      source: 'qishui',
      songs: {
        items: [{ id: 'track-1', name: '歌曲一', artists: [], album: { id: '', name: '' }, duration: 1000, source: 'qishui' }],
        total: 1,
        page: 2,
        pageSize: 10,
        hasMore: false,
      },
    };
    const getPlaylist = vi.fn(async () => detail);
    const base = createServices({ provider: 'qishui', logger: createLogger('silent') });
    const services = { ...base, playlist: { getPlaylist } } as unknown as Services;
    const config = loadConfig({
      ...process.env,
      API_KEYS: '',
      PROVIDER: 'qishui',
    } as NodeJS.ProcessEnv);
    const app = createApp({ services, config });

    const res = await request(app.callback())
      .get('/api/v1/playlists/playlist-1')
      .query({ page: '2', pageSize: '10', platform: 'qishui' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ code: 0, message: 'ok', data: detail });
    expect(getPlaylist).toHaveBeenCalledWith('playlist-1', 2, 10, 'qishui', true);

    getPlaylist.mockClear();
    const paginated = await request(app.callback())
      .get('/api/v1/playlists/playlist-1')
      .query({ page: '2', pageSize: '10', platform: 'qishui', all: 'false' });
    expect(paginated.status).toBe(200);
    expect(getPlaylist).toHaveBeenCalledWith('playlist-1', 2, 10, 'qishui', false);

    const removed = await request(app.callback()).get('/api/v1/playlists/playlist-1/songs');
    expect(removed.status).toBe(404);
    expect(getPlaylist).toHaveBeenCalledTimes(1);
    await base.close();
  });
});
