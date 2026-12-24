# music-api-core

音乐数据聚合 API 核心：**同一份实现，两种交付形态** —— 既可作为 npm 库编程调用，也可通过 Koa2 部署为 HTTP 服务。

> 当前状态：**骨架阶段**。目录结构、类型契约、路由、中间件、Provider/Service 接口已就绪；具体接口实现（上游请求与映射）为 TODO。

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

## 作为 npm 库调用

```ts
import { createMusicClient } from 'music-api-core';

const client = createMusicClient({ provider: 'netease' }); // 默认平台

// 查看各平台支持的登录方式
console.log(client.listPlatformAuthMethods());

// 平台相关登录：不传 platform 则用默认平台
// await client.loginByCookie(cookie, { platform: 'kugou' });
// const qr = await client.qrcodeStart('qq');  // 返回二维码内容，轮询 qrcodePoll(qr.unikey, 'qq')

// 内容接口（实现落地后可用）
// const songs = await client.search({ keyword: '海阔天空', pageSize: 5 });
// const url = await client.getSongUrl(songs.items[0].id, 'lossless');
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
| POST | `/auth/logout` | 登出 `{platform?}` |
| GET | `/auth/profile?platform=` | 当前用户 |

#### 内容接口（均支持 `?platform=` 选择平台，缺省用默认平台）

| Method | Path | 说明 |
|---|---|---|
| GET | `/health` | 健康检查（不鉴权） |
| GET | `/search?keyword=&type=song\|playlist\|artist\|album&page=&pageSize=&platform=` | 综合搜索 |
| GET | `/search/songs` `/search/playlists` `/search/artists` `/search/albums` | 分类搜索 |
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
