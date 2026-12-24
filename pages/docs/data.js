(function () {
  'use strict';

  const apiBase = 'http://localhost:3000/api/v1';
  const platformQuery = {
    name: 'platform',
    in: 'query',
    required: false,
    description: '平台标识：qq、qishui、kugou、netease；省略时使用默认平台。',
  };
  const platformBody = {
    name: 'platform',
    in: 'body',
    required: false,
    description: '平台标识：qq、qishui、kugou、netease；省略时使用默认平台。',
  };
  const searchExtraParams = [
    platformQuery,
    { name: 'cursor', in: 'query', required: false, description: '游标分页位置；省略时首页为 0，并可按 page 顺序推进。' },
    { name: 'searchId', in: 'query', required: false, description: '搜索会话 ID；翻页时回传上一页的 searchId 可复用同一会话。' },
  ];
  const keywordParam = {
    name: 'keyword',
    in: 'query',
    required: true,
    description: '搜索关键词，长度至少 1 个字符。',
  };
  const pageParam = (max) => [
    { name: 'page', in: 'query', required: false, description: '页码，默认 1。' },
    { name: 'pageSize', in: 'query', required: false, description: `每页条数，默认 30 或 50，上限 ${max}。` },
  ];
  const qualityParam = {
    name: 'quality',
    in: 'query',
    required: false,
    description: '音质：low、standard、high、lossless、hires、dolby、master。',
  };
  const idParam = { name: 'id', in: 'path', required: true, description: '平台侧资源 ID。' };

  const definitions = [
    {
      id: 'pages',
      title: '页面导航',
      short: '页面',
      description: '由 Koa 直接托管的 HTML 页面与前端静态资源。',
      status: 'page',
      items: [
        {
          id: 'page-home',
          method: 'PAGE',
          path: '/',
          pageHref: '/',
          title: '文档首页',
          summary: '项目文档与全部路由的总览入口。访问 http://localhost:3000/ 即可进入。',
          returns: 'HTML 文档首页。',
        },
        {
          id: 'page-login',
          method: 'PAGE',
          path: '/login.html',
          pageHref: '/login.html',
          title: '登录中心',
          summary: '四个平台切换登录。汽水音乐支持扫码登录、轮询、登录态校验与退出，其余平台展示预留页。',
          returns: 'HTML 登录中心。',
        },
        {
          id: 'page-docs',
          method: 'PAGE',
          path: '/docs/',
          pageHref: '/docs/',
          title: '接口文档',
          summary: '按路由查看请求方法、参数、调用示例、返回说明与当前实现状态。',
          returns: 'HTML 接口文档。',
        },
        {
          id: 'page-search',
          method: 'PAGE',
          path: '/search/',
          pageHref: '/search/',
          title: '搜索示例',
          summary: '汽水音乐搜索的完整前端对接示例：四种内容类型切换、真实结果卡片、请求预览、加载更多与错误处理。',
          returns: 'HTML 搜索示例页。',
        },
      ],
    },
    {
      id: 'system',
      title: '系统与平台',
      short: '系统',
      description: '服务健康检查与统一的平台注册信息。',
      items: [
        {
          id: 'health',
          method: 'GET',
          path: '/health',
          absoluteUrl: 'http://localhost:3000/health',
          title: '健康检查',
          summary: '探测 API 服务是否在线，返回固定状态对象。',
          sample: '',
          params: [],
          returns: '{ status: "ok" }',
        },
        {
          id: 'platforms',
          method: 'GET',
          path: '/api/v1/platforms',
          sample: '/platforms',
          title: '平台列表',
          summary: '列出当前服务注册的四个音乐平台标识。',
          params: [],
          returns: '["qq", "qishui", "kugou", "netease"]',
        },
        {
          id: 'providers',
          method: 'GET',
          path: '/api/v1/providers',
          sample: '/providers',
          title: 'Provider 兼容别名',
          summary: '与 /platforms 返回相同内容，兼容旧的 Provider 命名。',
          params: [],
          returns: '["qq", "qishui", "kugou", "netease"]',
        },
      ],
    },
    {
      id: 'auth',
      title: '认证 Auth',
      short: '认证',
      description: '平台相关登录、二维码状态机、Cookie 注入与会话管理。当前汽水音乐已完整接入。',
      items: [
        {
          id: 'auth-methods',
          method: 'GET',
          path: '/api/v1/auth/methods',
          sample: '/auth/methods',
          title: '列出平台鉴权方式',
          summary: '返回每个平台声明的鉴权方法、是否支持及说明。',
          params: [],
          returns: '各平台的 authMethods 列表。',
        },
        {
          id: 'auth-state',
          method: 'GET',
          path: '/api/v1/auth/state',
          sample: '/auth/state?platform=qishui',
          title: '查询登录状态',
          summary: '获取指定平台当前登录态、用户资料、会话与鉴权方式。汽水音乐返回真实登录态。',
          params: [platformQuery],
          returns: '{ platform, loggedIn, profile?, session?, methods }',
        },
        {
          id: 'auth-qr-start',
          method: 'POST',
          path: '/api/v1/auth/login/qrcode',
          sample: '/auth/login/qrcode',
          body: { platform: 'qishui' },
          actionHref: '/login.html',
          actionText: '前往登录页体验',
          title: '获取登录二维码',
          summary: '在 Node 进程内生成 web 风险参数并向上游取码，返回 PNG data URL 和服务端随机 unikey。',
          params: [platformBody],
          returns: '{ qrcode, imageUrl, unikey, expiresAt }',
        },
        {
          id: 'auth-qr-poll',
          method: 'GET',
          path: '/api/v1/auth/login/qrcode/:unikey',
          sample: '/auth/login/qrcode/{unikey}?platform=qishui',
          title: '轮询扫码状态',
          summary: '轮询指定二维码。状态为 waiting、scanned、confirmed 或 expired；确认后服务端会校验业务登录态。',
          params: [
            { name: 'unikey', in: 'path', required: true, description: '取码接口返回的随机二维码句柄。' },
            platformQuery,
          ],
          returns: '{ status, profile?, session? }',
        },
        {
          id: 'auth-cookie',
          method: 'POST',
          path: '/api/v1/auth/login/cookie',
          sample: '/auth/login/cookie',
          body: { cookie: 'sessionid=...; uid=...', platform: 'qishui' },
          title: 'Cookie 注入登录',
          summary: '提交包含 sessionid 的 Cookie，通过原生签名接口校验后建立本地会话。',
          params: [
            { name: 'cookie', in: 'body', required: true, description: '汽水音乐 Cookie 字符串，至少包含 sessionid。' },
            platformBody,
          ],
          returns: 'UserProfile',
        },
        {
          id: 'auth-logout',
          method: 'POST',
          path: '/api/v1/auth/logout',
          sample: '/auth/logout',
          body: { platform: 'qishui' },
          title: '退出登录',
          summary: '汽水音乐先通过 web passport 通知上游注销当前会话，再清除服务端 Cookie、用户资料、二维码与在途状态；上游未确认时仍完成本地清理并报告错误码。',
          params: [platformBody],
          returns: '{ attempted, succeeded, code? }',
        },
        {
          id: 'auth-profile',
          method: 'GET',
          path: '/api/v1/auth/profile',
          sample: '/auth/profile?platform=qishui',
          title: '当前用户资料',
          summary: '读取指定平台当前登录用户；未登录时 profile 为 null。',
          params: [platformQuery],
          returns: 'UserProfile | null',
        },
      ],
    },
    {
      id: 'search',
      title: '搜索 Search',
      short: '搜索',
      description: '统一 SearchService.search 按 type 分派。汽水音乐已接入歌曲、歌单、歌手与专辑搜索，其余 Provider 仍为骨架。',
      items: [
        {
          id: 'search-all',
          method: 'GET',
          path: '/api/v1/search',
          sample: '/search?keyword={keyword}&type=song&page=1&pageSize=30&platform=qishui',
          title: '综合搜索',
          summary: '单一入口按 type 切换歌曲、歌单、歌手、专辑。汽水音乐映射到 /luna/pc/search/{track|playlist|artist|album}，返回统一 Page 与 nextCursor/searchId。',
          params: [
            keywordParam,
            { name: 'type', in: 'query', required: false, description: 'song、playlist、artist、album，默认 song。' },
            ...pageParam(100),
            ...searchExtraParams,
          ],
          returns: 'Page<Song> | Page<Playlist> | Page<Artist> | Page<Album>',
        },
        {
          id: 'search-songs', method: 'GET', path: '/api/v1/search/songs',
          sample: '/search/songs?keyword={keyword}&platform=qishui', title: '搜索歌曲',
          summary: '固定 type=song 的快捷入口，内部仍调用统一的 services.search.search。',
          params: [keywordParam, ...pageParam(100), ...searchExtraParams], returns: 'Page<Song>',
        },
        {
          id: 'search-playlists', method: 'GET', path: '/api/v1/search/playlists',
          sample: '/search/playlists?keyword={keyword}&platform=qishui', title: '搜索歌单',
          summary: '固定 type=playlist 的快捷入口，内部仍调用统一的 services.search.search。',
          params: [keywordParam, ...pageParam(100), ...searchExtraParams], returns: 'Page<Playlist>',
        },
        {
          id: 'search-artists', method: 'GET', path: '/api/v1/search/artists',
          sample: '/search/artists?keyword={keyword}&platform=qishui', title: '搜索歌手',
          summary: '固定 type=artist 的快捷入口，内部仍调用统一的 services.search.search。',
          params: [keywordParam, ...pageParam(100), ...searchExtraParams], returns: 'Page<Artist>',
        },
        {
          id: 'search-albums', method: 'GET', path: '/api/v1/search/albums',
          sample: '/search/albums?keyword={keyword}&platform=qishui', title: '搜索专辑',
          summary: '固定 type=album 的快捷入口，内部仍调用统一的 services.search.search。',
          params: [keywordParam, ...pageParam(100), ...searchExtraParams], returns: 'Page<Album>',
        },
      ],
    },
    {
      id: 'songs',
      title: '歌曲 Songs',
      short: '歌曲',
      description: '歌曲详情、音质、播放链接与歌词路由。业务实现仍为骨架。',
      status: 'skeleton',
      items: [
        {
          id: 'song-detail', method: 'GET', path: '/api/v1/songs/:id',
          sample: '/songs/{id}?quality=lossless', title: '歌曲详情',
          summary: '按平台歌曲 ID 读取歌曲详情。',
          params: [idParam, qualityParam, { name: 'raw', in: 'query', required: false, description: '是否附带原始响应，布尔值。' }],
          returns: 'SongDetail',
        },
        {
          id: 'song-qualities', method: 'GET', path: '/api/v1/songs/:id/qualities',
          sample: '/songs/{id}/qualities', title: '可用音质',
          summary: '读取指定歌曲当前可用的音质列表。', params: [idParam], returns: 'QualityLevel[]',
        },
        {
          id: 'song-url', method: 'GET', path: '/api/v1/songs/:id/url',
          sample: '/songs/{id}/url?quality=lossless', title: '获取歌曲链接',
          summary: '按指定音质读取播放链接。',
          params: [idParam, qualityParam, { name: 'raw', in: 'query', required: false, description: '是否附带原始响应，布尔值。' }],
          returns: 'SongUrl',
        },
        {
          id: 'song-urls', method: 'POST', path: '/api/v1/songs/urls',
          sample: '/songs/urls', body: { ids: ['{id1}', '{id2}'], quality: 'lossless' }, title: '批量获取歌曲链接',
          summary: '一次请求多个歌曲 ID 的播放链接。',
          params: [
            { name: 'ids', in: 'body', required: true, description: '歌曲 ID 字符串数组，1–100 项。' },
            { name: 'quality', in: 'body', required: false, description: '音质，省略时由服务端决定。' },
          ],
          returns: 'SongUrl[]',
        },
        {
          id: 'song-lyric', method: 'GET', path: '/api/v1/songs/:id/lyric',
          sample: '/songs/{id}/lyric', title: '获取歌词',
          summary: '读取指定歌曲歌词与可选翻译。', params: [idParam], returns: 'Lyric',
        },
      ],
    },
    {
      id: 'playlists',
      title: '歌单 Playlists',
      short: '歌单',
      description: '歌单详情与歌单歌曲分页路由。业务实现仍为骨架。',
      status: 'skeleton',
      items: [
        {
          id: 'playlist-detail', method: 'GET', path: '/api/v1/playlists/:id',
          sample: '/playlists/{id}?page=1&pageSize=50', title: '歌单详情',
          summary: '读取歌单详情及歌曲分页。', params: [idParam, ...pageParam(200)], returns: 'PlaylistDetail',
        },
        {
          id: 'playlist-songs', method: 'GET', path: '/api/v1/playlists/:id/songs',
          sample: '/playlists/{id}/songs?page=1&pageSize=50', title: '歌单歌曲',
          summary: '分页读取指定歌单中的歌曲。', params: [idParam, ...pageParam(200)], returns: 'Page<Song>',
        },
      ],
    },
    {
      id: 'artists',
      title: '歌手 Artists',
      short: '歌手',
      description: '歌手详情、歌曲与专辑分页路由。业务实现仍为骨架。',
      status: 'skeleton',
      items: [
        {
          id: 'artist-detail', method: 'GET', path: '/api/v1/artists/:id',
          sample: '/artists/{id}', title: '歌手详情',
          summary: '读取歌手资料。', params: [idParam], returns: 'ArtistDetail',
        },
        {
          id: 'artist-songs', method: 'GET', path: '/api/v1/artists/:id/songs',
          sample: '/artists/{id}/songs?page=1&pageSize=50', title: '歌手歌曲',
          summary: '分页读取歌手歌曲。', params: [idParam, ...pageParam(100)], returns: 'Page<Song>',
        },
        {
          id: 'artist-albums', method: 'GET', path: '/api/v1/artists/:id/albums',
          sample: '/artists/{id}/albums?page=1&pageSize=50', title: '歌手专辑',
          summary: '分页读取歌手专辑。', params: [idParam, ...pageParam(100)], returns: 'Page<Album>',
        },
      ],
    },
    {
      id: 'albums',
      title: '专辑 Albums',
      short: '专辑',
      description: '专辑详情与专辑歌曲分页路由。业务实现仍为骨架。',
      status: 'skeleton',
      items: [
        {
          id: 'album-detail', method: 'GET', path: '/api/v1/albums/:id',
          sample: '/albums/{id}', title: '专辑详情',
          summary: '读取专辑资料。', params: [idParam], returns: 'AlbumDetail',
        },
        {
          id: 'album-songs', method: 'GET', path: '/api/v1/albums/:id/songs',
          sample: '/albums/{id}/songs?page=1&pageSize=50', title: '专辑歌曲',
          summary: '分页读取专辑歌曲。', params: [idParam, ...pageParam(200)], returns: 'Page<Song>',
        },
      ],
    },
  ];

  const groups = definitions.map((group) => {
    const status = group.status || 'live';
    return {
      ...group,
      items: group.items.map((item) => ({
        ...item,
        status: item.status || status,
        group: group.id,
        groupTitle: group.title,
        params: item.params || [],
      })),
    };
  });
  const routes = groups.flatMap((group) => group.items);

  window.MUSIC_API_DOCS = {
    apiBase,
    version: 'v1',
    defaultRoute: 'auth-qr-start',
    groups,
    routes,
    platforms: ['qq', 'qishui', 'kugou', 'netease'],
  };
})();
