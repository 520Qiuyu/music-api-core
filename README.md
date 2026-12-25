# music-api-core

音乐数据聚合 API 核心：**同一份实现，两种交付形态** —— 既可作为 npm 库编程调用，也可通过 Koa2 部署为 HTTP 服务。

> 当前状态：目录结构、类型契约、路由、中间件已就绪；**汽水音乐已接入登录、搜索、歌曲、歌单、歌手与专辑全部内容接口**，其余 Provider 仍为骨架。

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

- **文档首页**：`/`、`/home.html`、`/index.html`。包含页面导航、接口统计、26 个 API 路由的可搜索索引与模块筛选。
- **接口文档**：`/docs/`、`/docs/index.html`（兼容 `/docs`、`/docs.html`），路由详情使用 `?route=<route-id>`。每个页面与 API 路由都有对应说明，展示方法、路径、参数、cURL 示例、返回说明、实现状态以及上一篇 / 下一篇导航。
- **登录中心**：`/login/`、`/login/index.html`（兼容 `/login`、`/login.html`）。四个平台切换入口，汽水音乐已支持完整扫码，其余三个平台为预留页。兼容地址通过 `<base href="/login/">` 复用登录模块内的相对资源；直接打开 `pages/login/index.html` 同样可用。
- **搜索示例**：`/search/`、`/search/index.html`（兼容 `/search`、`/search.html`）。默认搜索“周杰伦”，支持四种类型切换、真实封面、请求预览与游标加载更多。四种结果均可点击打开对应详情弹窗：歌曲显示音质、实际获取的播放链接（含实际档位与复制按钮）、所属专辑，并支持在 `TXT` 纯文本与 `LRC` 时间轴歌词之间切换；歌手详情请求 `all=true`，直接显示详情内附带的全部歌曲与专辑作品；专辑详情请求 `all=true`，直接显示资料与全部歌曲；歌单展示信息及 `all=true` 完整媒体列表（歌曲、MV、视频）。歌单弹窗顶部有可编辑的歌单 ID 输入框，从搜索结果打开时自动填入当前 ID，也可改写后点击“加载”或按回车加载新歌单；空值/非数字会做本地校验。弹窗内的歌曲、专辑也可继续点击联动查看详情。
- **静态资源**：`/shared/site.css`、`/home/home.css`、`/home/home.js`、`/docs/docs.css`、`/docs/docs.js`、`/docs/data.js`、`/login/style.css`、`/login/index.js`、`/search/search.css`、`/search/search.js`。均不经过 API Key 鉴权。

登录页直接打开或通过 `/login.html` 访问时，接口使用完整前缀 `http://localhost:3000/api/v1`。

## 汽水音乐登录

- **二维码取码 / 轮询**：在 Node 进程内用 `jsdom` 运行随仓库保存的汽水 web SDK，捕获追加 `a_bogus` 后的最终请求，再由 Node `https` 重放；整个登录流程不启动 Chrome、Edge 或 CDP 调试端口。`src/providers/qishui/vendor/web-risk/` 保留了两份脚本的版本、来源与 SHA-256 说明。
- **扫码确认后的业务校验**：收到 `confirmed` 后，使用 `qishui-sign@4.0.1` 原生签名请求 `/luna/pc/me`，确认 `status_code === 0` 且有有效 `sessionid` 才返回登录成功。
- **接口与页面**：`POST /api/v1/auth/login/qrcode` 返回 PNG data URL、随机 `unikey` 与 `expiresAt`；`GET /api/v1/auth/login/qrcode/:unikey?platform=qishui` 返回 `waiting / scanned / confirmed / expired`。前端按 1.5 秒节奏轮询，支持刷新、过期提示、已扫码遮罩和退出登录。
- **Cookie 与会话**：上游 Cookie 保存在服务端会话 Cookie 罐；`unikey` 是随机句柄，不复用上游二维码 token。支持 `loginByCookie`、`profile`、`logout`、`exportSession` / `restoreSession`；导出会话包含 `profile`，24 小时本地有效期。登录成功后写入全局 Store 的 `auth.qishui.sessions` 数组（同一平台可保存多个账号 Cookie），`auth.qishui.active` 记录当前账号；同一账号重复登录会更新并置顶，登出只移除当前账号，其它账号 Cookie 保留，旧版 `auth.qishui.session` 会在启动时自动迁移。`QishuiLoginClient.listStoredSessions()/switchSession(accountId)` 可读取与切换已保存账号。业务请求统一通过 `QishuiLoginClient.getCookie()` 获取 Cookie，当前默认取 Store 会话集合中第一个有效账号（即使当前没有激活账号也可用）；后续 Cookie 选择策略只需调整该函数。
- **前端 Cookie 副本**：扫码确认后的 `qrcodePoll` 结果会同时返回顶层 `cookie` 和 `session.cookie`；登录页保存到 `localStorage` 的 `music-api-core:qishui:sessions`（`{ version: 1, activeId, accounts: [{ platform, accountId, cookie, expiresAt, profile, savedAt }] }`），同一平台按 `accountId` 更新并保留多个账号，登出时移除当前账号的本地副本。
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

### 汽水音乐歌单详情

- `GET /api/v1/playlists/:id?all=true&pageSize=50&platform=qishui` 一次返回歌单信息与媒体列表，不再提供独立的 `/playlists/:id/songs` 路由。`all` 默认 `true`，会沿上游游标自动拉取全部分页、合并并按条目 ID 去重，返回完整歌曲、MV 与视频列表（`songs.page=1`、`songs.hasMore=false`、`songs.total` 为实际合并数量）。完整模式下 `trackCount` 同步为实际返回的媒体条目总数，保证列表数量与统计一致；`all=false` 的分页模式保留上游计数。
- `all=false` 时保留分页模式，按 `page/pageSize` 返回单页；`pageSize` 同时作为 `all=true` 时每批向上游请求的 `count`。上游使用 `qishui-sign` 请求 `GET /luna/pc/playlist/detail`，参数 `playlist_id`、`cursor`（首页为空串）、`count`；完整模式或分页模式的页面结果在 `PlaylistService` 缓存 300 秒。
- 歌单信息映射：封面、标题、简介、创建者（含头像）、曲目总数、收藏数、分享数、评论数、创建时间、更新时间与标签（存在时）。
- 媒体列表同时读取 `media_resources[].entity.track` / `track_wrapper.track` 与 `media_resources[].entity.video`，统一复用 `Song` 容器。普通歌曲增加 `type: "song"`；视频条目中上游 `video.type === "mv"` 映射为 `type: "mv"`，其余短视频映射为 `type: "video"`。`type` 仅汽水音乐设置，其它 Provider 可省略。
- MV / 视频映射：`id` 取 `video_id`，`name` 取 `title`（缺失时用 `description` 或空字符串），`duration` 取时长，封面取 `cover_url` / `share_cover_url` / `image_url`；歌手取 `artists[]`（也兼容 `user_info` 创作者信息）。视频没有专辑，`album` 返回 `null`；确实没有歌手信息时 `artists` 返回 `null`。普通歌曲的 `artists` 为数组、`album` 为对象。

### 汽水音乐歌曲、歌手与专辑

- **歌曲详情**：`GET /api/v1/songs/:id?type=song&platform=qishui`。`type` 可为 `song` / `mv` / `video`，默认 `song`。`song` 使用 `POST /luna/pc/track_v2`（`track_id`、`media_type=track`、`queue_type=''`）；`mv` / `video` 使用 `POST /luna/pc/video_v2`，body 为 `{ video_id, type: 'mv' | 'ugc_video', scene_name: 'library', queue_type: 'favorite_track_playlist' }`。视频详情同样映射为 `SongDetail`，`type` 返回 `'mv'` 或 `'video'`，`album` 为 `null`，歌手取视频 artists/创作者，时长和封面取视频信息。汽水音质/视频清晰度保持原始值：音频为 `medium`、`higher`、`highest`、`lossless`、`hi_res`、`spatial`，视频为 `normal`、`adapt`、`adapt_lower`、`adapt_lowest` 等。
- **歌曲链接**：`GET /api/v1/songs/:id/url?quality=&type=song&platform=qishui`。`type=song` 解析 `track_player.video_model`，按目标音频音质从高到低逐级降档选择 `video_list`；`type=mv/video` 解析 `video_v2` 的 `player_infos[].video_model`，取完整视频模型（跳过后续剪辑片段），按视频原始 `video_meta.quality` 过滤后选择码率最高的一路，未指定清晰度时直接选全部可用流中码率最高的一路。响应结构仅保留 `{ url, quality }`，`quality` 为实际返回的原始档位。`POST /songs/urls` 的 body 同样支持 `type`，批量请求并忽略单个失败项，数组元素同样是 `{ url, quality }`。
- **歌词**：`GET /api/v1/songs/:id/lyric?platform=qishui` 支持 KRC（`[startMs,durationMs]<...>`）与 LRC 时间标签，统一返回 `{ lrc, txt, translate? }`：`lrc` 为标准带时间标签文本，`txt` 为逐行纯文本，只有上游存在翻译时才返回 `translate` 纯文本。
- **歌手详情**：`GET /api/v1/artists/:id?all=true&page=&pageSize=&platform=qishui` 映射头像、粉丝数、歌曲数、别名、简介、可选热门歌曲/专辑，并在 `songs` 中附带歌曲列表。`all` 默认 `true`，沿歌曲接口游标继续拉取、按歌曲 ID 合并去重，直到空页/重复游标或上游明确结束，返回 `songs.page=1`、`songs.hasMore=false`、`songs.total=实际获取数`；`all=false` 时按 `page/pageSize` 本地分页，兼容上游忽略 `count` 的情况。`/artists/:id/songs` 同样支持 `all` 且默认 `true`，直接返回完整可用歌曲列表；传 `all=false` 才按 `page/pageSize` 分页。`/artists/:id/albums` 保持独立分页。
- **专辑详情**：`GET /api/v1/albums/:id?all=true&page=&pageSize=&platform=qishui` 请求 `/luna/pc/albums/{id}?ignore_tracks=false`，映射封面、歌手、发行时间、曲目数、简介、唱片公司及歌曲列表。上游一次返回全部曲目，`all` 默认 `true` 原样返回完整列表（`hasMore=false`）；`all=false` 时对曲目做本地 `page/pageSize` 分页并返回 `hasMore/nextCursor`。`/albums/:id/songs` 复用完整结果。
- **缓存**：歌曲详情/音质/歌词与专辑详情缓存 300 秒，播放链接缓存 60 秒，歌手歌曲 120 秒，歌手详情/专辑 300 秒。所有内容接口均支持可选 `platform`，SDK 对应方法增加可选的 `platform` 参数。

页面通过完整地址访问登录接口，服务端 CORS 已允许 `file://` 页面的预检与请求。若修改 API 端口或前缀，可同步修改 `pages/login/index.html` 的 `data-api-prefix`（脚本内默认值在 `pages/login/index.js`）。若启用了 `API_KEYS`，可在浏览器控制台执行 `localStorage.setItem('music-api-key', '你的 key')` 后刷新；未启用时无需额外配置。

## 全局 Store 与持久化

服务通过 [GlobalStore](src/infra/store.ts) 持有一份全局数据 Store，并从 `createServices()` 注入所有 Provider：

- **内存读写**：`get` / `has` / `set` / `delete` / `clear`，值为可 JSON 序列化的数据。
- **多值集合**：`getList(key)` / `setList(key, items)` 用于保存同一键下的多个条目（例如同平台多个账号 Cookie）。
- **启动恢复**：服务启动时同步读取 `SESSION_FILE`（默认 `~/.music-api-core/session.json`，支持 `~/` 展开），Provider 构造阶段即可恢复会话。
- **写回策略**：`set` / `delete` 后约 100 毫秒防抖写回；登录、Cookie 登录、登出后立即写盘；另按 `STORE_FLUSH_INTERVAL_MS`（默认 30000 毫秒）定时写回脏数据。
- **退出写回**：`createServices().close()` / `client.close()` / `SIGINT` / `SIGTERM` 都会调用 Store 的 `close()`，停止定时器并写回最后一批变更。
- **落盘格式**：`{ "version": 1, "updatedAt": 时间戳, "data": { "auth.qishui.sessions": [{ "accountId": "...", "cookie": "...", "expiresAt": ..., "profile": ..., "updatedAt": ... }], "auth.qishui.active": "账号 ID" } }`。使用同目录临时文件 + `rename` 原子替换，目录权限目标 `0700`、文件 `0600`。
- **异常保护**：写入失败会重新标记为脏数据并等待定时重试；启动时遇到损坏或不支持的 Store 文件会直接报错，避免静默覆盖。Store 文件包含登录 Cookie，请勿提交到版本库或公开分享。

全局 Store 文件不是内存缓存：退出登录只移除当前账号，其余同平台账号仍保留；账号会话过期后在访问或重启时从集合中清理；显式登出后 `auth.qishui.active` 为 `null`，重启不会自动登录其它账号。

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
| GET | `/playlists/:id?all=true&page=&pageSize=&platform=` | 歌单信息 + 歌曲列表；`all` 默认 true 返回完整歌曲，`false` 时单页分页 |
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
