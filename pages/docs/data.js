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
    description: '音质/清晰度：通用值为 low、standard、high、lossless、hires、dolby、master；汽水音频保持 medium、higher、highest、lossless、hi_res、spatial；汽水视频保持 normal、lower、lowest、adapt、adapt_lower、adapt_lowest、ultra 等上游原始值。',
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
          summary: '汽水音乐搜索的完整前端对接示例：四种内容类型切换、真实结果卡片、请求预览、加载更多与错误处理；歌单结果可点击打开详情弹窗并展示完整媒体列表。普通歌曲、MV、视频均可点击，详情和 URL 请求携带 type=song/mv/video，后端分别调用 track_v2 / video_v2。弹窗顶部可编辑歌单 ID，默认填入当前歌单，输入新 ID 后可继续加载其它歌单。',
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
          summary: '轮询指定二维码。状态为 waiting、scanned、confirmed 或 expired；确认后服务端会校验业务登录态、写入全局多账号 Store，并在确认结果中同时返回顶层 cookie 与 session.cookie。',
          params: [
            { name: 'unikey', in: 'path', required: true, description: '取码接口返回的随机二维码句柄。' },
            platformQuery,
          ],
          returns: '{ status, cookie?, profile?, session? }',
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
      description: '歌曲详情（含音质列表）、播放链接、批量链接与歌词解析。汽水音乐已接入，其余 Provider 仍为骨架。',
      items: [
        {
          id: 'song-detail', method: 'GET', path: '/api/v1/songs/:id',
          sample: '/songs/{id}?type=song&platform=qishui', title: '歌曲详情',
          summary: '按平台媒体 ID 读取详情。汽水音乐按 type 分派：song 使用 track_v2；mv / video 使用 video_v2，返回视频时长、封面、创作者、原始清晰度与视频流。type 默认 song。',
          params: [idParam, { name: 'type', in: 'query', required: false, description: '媒体类型：song、mv 或 video；默认 song。汽水独有，非 song 走 video_v2。' }, qualityParam, { name: 'raw', in: 'query', required: false, description: '是否附带原始响应，布尔值。' }],
          returns: 'SongDetail',
        },
        {
          id: 'song-qualities', method: 'GET', path: '/api/v1/songs/:id/qualities',
          sample: '/songs/{id}/qualities', title: '可用音质',
          summary: '读取指定歌曲当前可用的音质列表。', params: [idParam], returns: 'QualityLevel[]',
        },
        {
          id: 'song-url', method: 'GET', path: '/api/v1/songs/:id/url',
          sample: '/songs/{id}/url?type=mv&platform=qishui', title: '获取歌曲或视频链接',
          summary: '按 type 获取链接：song 使用 track_v2 并按音频音质逐级降档；mv / video 使用 video_v2，按原始视频清晰度选择，未指定时选码率最高流。响应仅包含 { url, quality }，quality 为原始音质/清晰度。',
          params: [idParam, { name: 'type', in: 'query', required: false, description: '媒体类型：song、mv 或 video；默认 song。非 song 走 video_v2。' }, qualityParam, { name: 'raw', in: 'query', required: false, description: '是否附带原始响应，布尔值。' }],
          returns: '{ url, quality }',
        },
        {
          id: 'song-urls', method: 'POST', path: '/api/v1/songs/urls',
          sample: '/songs/urls', body: { ids: ['{id1}', '{id2}'], quality: 'lossless' }, title: '批量获取歌曲链接',
          summary: '一次请求多个歌曲 ID 的播放链接，每项只返回 { url, quality }，单个失败项会被忽略。',
          params: [
            { name: 'ids', in: 'body', required: true, description: '歌曲 ID 字符串数组，1–100 项。' },
            { name: 'quality', in: 'body', required: false, description: '音质，省略时由服务端决定。' },
            { name: 'type', in: 'body', required: false, description: '媒体类型：song、mv 或 video；默认 song。非 song 走 video_v2。' },
          ],
          returns: '{ url, quality }[]',
        },
        {
          id: 'song-lyric', method: 'GET', path: '/api/v1/songs/:id/lyric',
          sample: '/songs/{id}/lyric', title: '获取歌词',
          summary: '读取指定歌曲歌词，统一返回 { lrc, txt, translate? }；translate 仅在有翻译时出现。', params: [idParam], returns: '{ lrc, txt, translate? }',
        },
      ],
    },
    {
      id: 'playlists',
      title: '歌单 Playlists',
      short: '歌单',
      description: '歌单信息与歌曲列表一次返回。汽水音乐已接入，其余 Provider 仍为骨架。',
      items: [
        {
          id: 'playlist-detail', method: 'GET', path: '/api/v1/playlists/:id',
          sample: '/playlists/{id}?page=1&pageSize=50&platform=qishui', title: '歌单详情与歌曲列表',
          summary: '一次返回歌单封面、创建者、条目数量、简介、收藏/分享/评论数、创建与更新时间，以及统一 Song 容器中的歌曲、MV、视频列表。汽水条目带 type：song / mv / video；视频缺少专辑时 album=null，缺少歌手时 artists=null。all 默认 true，自动拉取全部游标页并返回完整混排列表；all=false 时按 page/pageSize 返回单页。',
          params: [
            idParam,
            ...pageParam(200),
            platformQuery,
            { name: 'all', in: 'query', required: false, description: '是否获取完整歌曲列表，默认 true；传 false 时按 page/pageSize 分页，支持 true/false、1/0、yes/no。' },
          ],
          returns: 'PlaylistDetail { playlist fields, songs: Page<Song>, tags?, createTime?, updateTime? }',
        },
      ],
    },
    {
      id: 'artists',
      title: '歌手 Artists',
      short: '歌手',
      description: '歌手详情、歌曲与专辑分页。汽水音乐已接入，其余 Provider 仍为骨架。',
      items: [
        {
          id: 'artist-detail', method: 'GET', path: '/api/v1/artists/:id',
          sample: '/artists/{id}?all=true', title: '歌手详情',
          summary: '读取歌手资料与歌曲列表。all 默认 true，自动沿游标获取全部可用歌曲并放入 songs；all=false 时按 page/pageSize 本地分页。',
          params: [idParam, ...pageParam(100), { name: 'all', in: 'query', required: false, description: '是否加载全部歌曲，默认 true；传 false 时只返回指定页。' }],
          returns: '{ ...ArtistDetail, songs: Page<Song> }',
        },
        {
          id: 'artist-songs', method: 'GET', path: '/api/v1/artists/:id/songs',
          sample: '/artists/{id}/songs?all=true', title: '歌手歌曲',
          summary: '读取歌手歌曲。all 默认 true，自动获取全部可用歌曲；all=false 时按 page/pageSize 本地分页。',
          params: [idParam, ...pageParam(100), { name: 'all', in: 'query', required: false, description: '是否加载全部歌曲，默认 true；传 false 时只返回指定页。' }],
          returns: 'Page<Song>',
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
      description: '专辑详情（包含完整歌曲列表）与歌曲分页。汽水音乐已接入，其余 Provider 仍为骨架。',
      items: [
        {
          id: 'album-detail', method: 'GET', path: '/api/v1/albums/:id',
          sample: '/albums/{id}?all=true', title: '专辑详情',
          summary: '读取专辑资料与歌曲列表。all 默认 true，返回专辑全部歌曲；all=false 时按 page/pageSize 只返回指定页。',
          params: [idParam, ...pageParam(200), { name: 'all', in: 'query', required: false, description: '是否返回全部歌曲，默认 true；传 false 时只返回指定页。' }],
          returns: '{ ...AlbumDetail, songs: Page<Song> }',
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
