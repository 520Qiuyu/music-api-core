# music-api-core

音乐数据聚合 API 核心：**同一份实现，两种交付形态** —— 既可作为 npm 库编程调用，也可通过 Koa2 部署为 HTTP 服务。

> 当前状态：目录结构、类型契约、路由、中间件已就绪；**汽水音乐已接入二维码登录、Cookie 登录、会话校验与四类型搜索**，其余 Provider 与内容接口仍为骨架。

## 支持平台

| 平台 | 标识 | 鉴权方式 |
|---|---|---|
| QQ音乐 | `qq` | 二维码（QQ 扫码）、Cookie |
| 汽水音乐 | `qishui` | 二维码（App/抖音扫码）、Cookie |
| 酷狗音乐 | `kugou` | 二维码（App 扫码）、Cookie |
| 网易云音乐 | `netease` | 二维码、Cookie |

**认证按平台区分**：每个平台独立的鉴权方式组合，由 `capabilities()` / `/api/v1/auth/methods` 声明；所有登录接口支持 `platform` 参数选择平台。
**当前仅支持二维码登录与 Cookie 注入**（`AuthMethod` 类型保留 password/sms/email 供未来扩展）。

## 能力

- 登录：二维码 / Cookie 注入（按平台）
- 搜索：歌曲、歌单、歌手、专辑
- 歌曲：详情、可选音质、播放链接（含批量）、歌词
- 歌单详情（分页）、歌手详情（歌曲/专辑）、专辑详情（歌曲）
- 统一响应 `{code, message, data}`、统一错误码
- 缓存（内存 LRU，可扩展 Redis）、限流（IP + API Key 双层令牌桶）、API Key 鉴权

## 快速开始

```bash
npm install
npm run dev          # tsx watch 启动 HTTP 服务（默认 :3000）
npm run build        # tsup 构建 dist（库 + 服务双产物）
npm test             # vitest
npm run typecheck    # tsc --noEmit
```

启动 API 服务后访问 `http://localhost:3000/` 会直接进入文档首页（`pages/home.html`）。文档站点、登录页以及 CSS / JS 静态资源均由 Koa 后端托管，也可以直接打开 `pages/home.html` 或 `pages/login/index.html`。页面按模块分目录存放：

```text
pages/
├─ home.html              # 首页入口（按需求保留在 pages 根下）
├─ home/                  # 首页样式与脚本
├─ docs/                  # 接口文档：index.html / docs.css / docs.js / data.js
├─ login/                 # 登录中心：index.html / index.js / style.css
├─ search/                # 搜索示例：index.html / search.css / search.js
└─ shared/                # 首页与文档共用的 site.css
```

- **文档首页**：`/`、`/home.html`、`/index.html`。包含页面导航、接口统计、27 个 API 路由的可搜索索引与模块筛选。
- **接口文档**：`/docs/`、`/docs/index.html`（兼容 `/docs`、`/docs.html`），路由详情使用 `?route=<route-id>`。每个页面与 API 路由都有对应说明，展示方法、路径、参数、cURL 示例、返回说明、实现状态以及上一篇 / 下一篇导航。
- **登录中心**：`/login/`、`/login/index.html`（兼容 `/login`、`/login.html`）。四个平台切换入口，汽水音乐已支持完整扫码，其余三个平台为预留页。兼容地址通过 `<base href="/login/">` 复用登录模块内的相对资源；直接打开 `pages/login/index.html` 同样可用。
- **搜索示例**：`/search/`、`/search/index.html`（兼容 `/search`、`/search.html`）。默认搜索“周杰伦”，支持歌曲、歌单、歌手、专辑四种类型切换、热门关键词、请求地址预览与复制、真实封面展示、空状态、错误重试及 `cursor + searchId` 加载更多。
- **静态资源**：`/shared/site.css`、`/home/home.css`、`/home/home.js`、`/docs/docs.css`、`/docs/docs.js`、`/docs/data.js`、`/login/style.css`、`/login/index.js`、`/search/search.css`、`/search/search.js`。均不经过 API Key 鉴权。

登录页直接打开或通过 `/login.html` 访问时，接口使用完整前缀 `http://localhost:3000/api/v1`。

## 汽水音乐登录

- **二维码取码 / 轮询**：在 Node 进程内用 `jsdom` 运行随仓库保存的汽水 web SDK，捕获追加 `a_bogus` 后的最终请求，再由 Node `https` 重放；整个登录流程不启动 Chrome、Edge 或 CDP 调试端口。`src/providers/qishui/vendor/web-risk/` 保留了两份脚本的版本、来源与 SHA-256 说明。
- **扫码确认后的业务校验**：收到 `confirmed` 后，使用 `qishui-sign@4.0.1` 原生签名请求 `/luna/pc/me`，确认 `status_code === 0` 且有有效 `sessionid` 才返回登录成功。
- **接口与页面**：`POST /api/v1/auth/login/qrcode` 返回 PNG data URL、随机 `unikey` 与 `expiresAt`；`GET /api/v1/auth/login/qrcode/:unikey?platform=qishui` 返回 `waiting / scanned / confirmed / expired`。前端按 1.5 秒节奏轮询，支持刷新、过期提示、已扫码遮罩和退出登录。
- **Cookie 与会话**：上游 Cookie 保存在服务端会话 Cookie 罐；`unikey` 是随机句柄，不复用上游二维码 token。支持 `loginByCookie`、`profile`、`logout`、`exportSession` / `restoreSession`；导出会话包含 `profile`，24 小时本地有效期。扫码或 Cookie 登录成功后会自动写入全局 Store 的 `auth.qishui.session` 键，服务启动时自动恢复，登出时删除。
- **退出登录**：参考 demo 的 `RendererService.callLoginSdkLogout` 流程，先以当前 Cookie 调用 `GET /passport/web/logout/`（`next=https://www.qishui.com`、`need_redirect=0`，`a_bogus` 仍由本地 SDK 生成）。无论上游确认与否都会清除 Cookie 罐、用户资料、二维码与在途状态；`POST /api/v1/auth/logout` 返回 `{ attempted, succeeded, code? }`。上游未确认时登录页会提示“本地登录态已清除，但上游注销请求未确认”。该操作注销当前登录会话，其它独立设备或账号本身不在此范围内。
- **环境配置**：`QISHUI_DEVICE_ID`、`QISHUI_INSTALL_ID`、`QISHUI_VERSION_NAME`、`QISHUI_VERSION_CODE`、`QISHUI_TIMEOUT_MS` 见 [.env.example](.env.example)。也兼容参考示例的 `SODA_*` 对应变量。
- **签名运行环境**：`qishui-sign` 的本地原生签名依赖匹配目标平台的 `bdms` 模块；当前 Windows x64 + Node 22.16 环境已实测。其他平台部署时需选择该包支持的签名环境。通过 SDK 做一次性脚本时，结束请调用 `await client.close()` 释放 jsdom 窗口。

## 汽水音乐搜索

- **统一入口**：`SearchService` 只保留一个 `search(req)`，按 `req.type`（`song / playlist / artist / album`）分派到 Provider；搜索结果按平台、类型、关键词与分页参数缓存 60 秒。HTTP 的 `/search/songs` 等地址只是固定 `type` 的兼容别名。
- **请求层**：使用 `qishui-sign/request` 的 `qishuiRequest`，GET `/luna/pc/search/{track|playlist|artist|album}`；公共参数、`X-Helios / X-Medusa`、`X-SS-STUB` 均由 npm 包处理。未登录时以游客参数请求，已登录时自动带上全局会话 Cookie 和 `x-luna-is-local-user: 1`。
- **请求参数**：必填 `keyword`；`page` 默认 1、`pageSize` 默认 30；`platform=qishui` 选择汽水。每次请求生成 UUID v4 `search_id`，`search_method=input`，`cursor` 首页为 `0`。翻页可传 `page` 顺序推进，或直接回传上一页的 `cursor` 与 `searchId`。
- **响应映射**：`Page<T>` 的 `items` 映射为统一 `Song / Playlist / Artist / Album`；额外返回 `nextCursor`、`searchId` 与 `hasMore`。`total` 为当前页映射数量（上游不提供总数），`pageSize` 为调用方请求值；汽水当前每页实际返回数量由上游决定，默认约 20 条。
- **错误处理**：HTTP 非 2xx、上游非 0 `status_code`、风控响应头（`bdturing-verify` / `x-tt-verify-passport-decision`）以及缺失 `result_groups` 都会明确返回统一错误码。实测搜索成功响应可能省略 `status_code`，此时以 HTTP 成功与搜索结构完整为准。
- **代码位置**：[business-client.ts](src/providers/qishui/business-client.ts)（签名请求与游标分页）、[mapper.ts](src/providers/qishui/mapper.ts)（四类型实体映射）、[search.service.ts](src/services/search.service.ts)（单一服务入口、分派、校验与缓存）。

页面通过完整地址访问登录接口，服务端 CORS 已允许 `file://` 页面的预检与请求。若修改 API 端口或前缀，可同步修改 `pages/login/index.html` 的 `data-api-prefix`（脚本内默认值在 `pages/login/index.js`）。若启用了 `API_KEYS`，可在浏览器控制台执行 `localStorage.setItem('music-api-key', '你的 key')` 后刷新；未启用时无需额外配置。

## 全局 Store 与持久化

服务通过 [GlobalStore](src/infra/store.ts) 持有一份全局数据 Store，并从 `createServices()` 注入所有 Provider：

- **内存读写**：`get` / `has` / `set` / `delete` / `clear`，值为可 JSON 序列化的数据。
- **启动恢复**：服务启动时同步读取 `SESSION_FILE`（默认 `~/.music-api-core/session.json`，支持 `~/` 展开），Provider 构造阶段即可恢复会话。
- **写回策略**：`set` / `delete` 后约 100 毫秒防抖写回；登录、Cookie 登录、登出后立即写盘；另按 `STORE_FLUSH_INTERVAL_MS`（默认 30000 毫秒）定时写回脏数据。
- **退出写回**：`createServices().close()` / `client.close()` / `SIGINT` / `SIGTERM` 都会调用 Store 的 `close()`，停止定时器并写回最后一批变更。
- **落盘格式**：`{ "version": 1, "updatedAt": 时间戳, "data": { "auth.qishui.session": { "cookie": "...", "expiresAt": ..., "profile": ... } } }`。使用同目录临时文件 + `rename` 原子替换，目录权限目标 `0700`、文件 `0600`。
- **异常保护**：写入失败会重新标记为脏数据并等待定时重试；启动时遇到损坏或不支持的 Store 文件会直接报错，避免静默覆盖。Store 文件包含登录 Cookie，请勿提交到版本库或公开分享。

全局 Store 文件不是内存缓存：退出登录或会话过期后，`auth.qishui.session` 会被删除；进程重启时已过期的会话也会被丢弃。

HTTP 服务启动时默认启用文件持久化。直接使用 `createMusicClient()` 或 `createServices()` 时，传入 `storeFile` 即可启用同一套落盘能力；省略时使用纯内存 Store。

## 作为 npm 库调用

```ts
import { createMusicClient } from 'music-api-core';

const client = createMusicClient({ provider: 'netease' }); // 默认平台

// 查看各平台支持的登录方式
console.log(client.listPlatformAuthMethods());

// 平台相关登录：不传 platform 则用默认平台
// await client.loginByCookie(cookie, { platform: 'kugou' });
// const qr = await client.qrcodeStart('qq');  // 返回二维码内容，轮询 qrcodePoll(qr.unikey, 'qq')

// 汽水音乐搜索（当前已实现四类型搜索）
// const songs = await client.search({ keyword: '周杰伦', pageSize: 10, platform: 'qishui' });
// const next = await client.search({
//   keyword: '周杰伦', platform: 'qishui',
//   cursor: songs.nextCursor, searchId: songs.searchId,
// });
```

## 作为 HTTP 服务部署

```bash
npx music-api-server --port 3000   # 或 npm start
# 或编程式：
import { createApp, createServices } from 'music-api-core/server';
```

环境变量见 [.env.example](.env.example)。

### API 一览（前缀 `/api/v1`）

#### 平台与认证（平台相关）

| Method | Path | 说明 |
|---|---|---|
| GET | `/platforms` | 平台列表（`/providers` 为兼容别名） |
| GET | `/auth/methods` | 各平台支持的鉴权方式 |
| GET | `/auth/state?platform=` | 指定平台鉴权状态 |
| POST | `/auth/login/cookie` | Cookie 注入 `{cookie,platform?}` |
| POST | `/auth/login/qrcode` | 获取二维码 `{platform?}` → `{qrcode,unikey,expiresAt}` |
| GET | `/auth/login/qrcode/:unikey?platform=` | 轮询扫码状态 |
| POST | `/auth/logout` | 登出 `{platform?}`，汽水返回 `{attempted,succeeded,code?}` |
| GET | `/auth/profile?platform=` | 当前用户 |

#### 内容接口（均支持 `?platform=` 选择平台，缺省用默认平台）

| Method | Path | 说明 |
|---|---|---|
| GET | `/health` | 健康检查（不鉴权） |
| GET | `/search?keyword=&type=song\|playlist\|artist\|album&page=&pageSize=&platform=&cursor=&searchId=` | 统一搜索入口；汽水已实现 |
| GET | `/search/songs` `/search/playlists` `/search/artists` `/search/albums` | 固定 type 的兼容别名，内部调用同一个 SearchService.search |
| GET | `/songs/:id` | 歌曲详情 |
| GET | `/songs/:id/qualities` | 可选音质列表 |
| GET | `/songs/:id/url?quality=lossless` | 播放链接 |
| POST | `/songs/urls` | 批量链接 `{ids:[], quality?}` |
| GET | `/songs/:id/lyric` | 歌词 |
| GET | `/playlists/:id?page=&pageSize=` | 歌单详情+歌曲分页 |
| GET | `/playlists/:id/songs` | 歌单歌曲 |
| GET | `/artists/:id` | 歌手详情 |
| GET | `/artists/:id/songs` `/artists/:id/albums` | 歌手作品 |
| GET | `/albums/:id` | 专辑详情 |
| GET | `/albums/:id/songs` | 专辑歌曲 |

鉴权：`X-API-Key: <key>` 或 `Authorization: Bearer <key>`（`API_KEYS` 为空则不校验）。

## 目录结构

```
src/
├── index.ts          # npm 入口：createMusicClient
├── server.ts         # CLI 入口：启动 Koa2
├── config/           # 环境配置解析
├── types/            # 统一类型契约（含 Platform/AuthMethod/QrcodeSession）
├── errors/           # MusicApiError + 错误码
├── infra/            # HttpClient / Cache / RateLimit / Logger
├── providers/
│   ├── base.ts           # IProvider 接口（含平台鉴权方法）
│   ├── base-provider.ts  # BaseProvider：默认骨架（抛 Not implemented）
│   ├── qq/ qishui/ kugou/ netease/   # 四个平台 Provider 骨架
│   └── registry.ts       # 平台注册表
├── services/         # 业务服务层（AuthService 平台化，HTTP 与 SDK 共用）
└── server/           # Koa2 app / middleware / routes
```

## 下一步（实现阶段）

1. `infra/http.ts` 接入 undici（超时/重试/代理/UA 池/cookie jar）
2. 各平台 `providers/<platform>/`：拆 `api.ts`（请求构造+加密）+ `mapper.ts`（原始 JSON → 统一类型）
3. `services/*`：委托 provider + 缓存 + 降级
4. 二维码登录流程各平台差异（轮询接口/状态码映射到统一 `QrcodeStatus`）

完整设计见 [docs/设计方案.md](docs/设计方案.md)。
