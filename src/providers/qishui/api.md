# 汽水音乐业务接口清单（qishui Provider 待实现部分）

> 目的：`music-api-core` 的 `QishuiProvider` 目前只实现了二维码 / Cookie 登录与会话校验（`src/providers/qishui/login-client.ts`）。本文从 `D:\Download\SodaMusic` 还原出的客户端源码里，筛出补齐 `IProvider` 业务方法（搜索、歌曲 / 播放 / 歌词、歌单、歌手、专辑）要用的上游接口，列清路径、HTTP 方法、参数与关键响应字段，供后续直接实现。
>
> - 提取基准：`D:\Download\SodaMusic\restored\win-3.5.2\src\src\`（Windows 3.5.2，sourcemap 还原的完整 TS 源码；macOS 3.7.0 的 `unpacked/` 没有 sourcemap，只作对照）。
> - 性质：**静态源码提取，未做线上实测**；字段名均来自客户端的请求 / 响应接口定义与页面、播放器实际取值。真正对接时以实际响应为准。
> - 日期：2026-12-24。

## 0. 结论速查：Provider 方法 → 上游接口

| `IProvider` 方法 | 上游 IDL 函数 | HTTP | 路径（`https://api.qishui.com` 之后） | 一句话参数 |
|---|---|---|---|---|
| `search` | `Search` | GET | `/luna/pc/search/track` | `q`、`cursor=0`、`search_id`、`search_method` |
| `searchPlaylists` | `Search` | GET | `/luna/pc/search/playlist` | 同上，仅 `search_type` 不同 |
| `searchArtists` | `Search` | GET | `/luna/pc/search/artist` | 同上 |
| `searchAlbums` | `Search` | GET | `/luna/pc/search/album` | 同上 |
| `getSong` / `getSongQualities` / `getSongUrl` / `getLyric` | `GetTrackV2` | POST | `/luna/pc/track_v2` | JSON body：`track_id`、`media_type=track`、`queue_type` |
| `getPlaylist` / `getPlaylistSongs` | `GetPlaylistDetail` | GET | `/luna/pc/playlist/detail` | `playlist_id`、`cursor`、`count` |
| `getArtist` | `GetArtistDetail` | GET | `/luna/pc/artists/{artist_id}` | 路径 `artist_id`；query `locate_item_id=` |
| `getArtistSongs` | `ListArtistTracks` | GET | `/luna/pc/artists/{artist_id}/tracks` | `cursor=''`、`count='50'`（可选 `sort_type`） |
| `getArtistAlbums` | `ListArtistAlbums` | GET | `/luna/pc/artists/{artist_id}/albums` | `cursor=''`、`count='50'` |
| `getAlbum` / `getAlbumSongs` | `GetAlbumDetail` | GET | `/luna/pc/albums/{album_id}` | query `ignore_tracks=false`，一次返回全部曲目 |
| （非 `IProvider`，搜索联想可选用） | `Sug` | GET | `/luna/pc/sug` | `q`、`sug_scene=main`、`sug_search_id` |
| （已实现，仅备查）`profile` / 登录校验 | `GetMyInfo` | GET | `/luna/pc/me` | `login-client.ts` 的 `fetchProfile` 已在使用 |

**只有这 7 个业务接口（`Search`、`GetTrackV2`、`GetPlaylistDetail`、`GetArtistDetail`、`ListArtistTracks`、`ListArtistAlbums`、`GetAlbumDetail`）是补齐 Provider 必须的**；`Sug` 是搜索框联想，按需加。

## 1. 请求约定

### 1.1 域名与“为什么是 `/luna/pc/...`”

- Base URL：`https://api.qishui.com`（`services/request/request.ts` 的 `apiCaller` 固定拼接）。
- 客户端的 IDL（`idl/goapi/main.ts`）对同一个函数常声明多条候选路径（`/luna/...`、`/luna/pc/...`、`/luna/h5/...`，GET / POST 都有）。真正发请求前，`apiCaller` 先选 **路径以 `/luna/pc/` 开头、且 method 等于 `services/request/methods.ts` 中登记值** 的那条，否则退到第一条 method 匹配的路径。
- 因此 PC 端 3.5.2 实际用的是上表里的 `/luna/pc/...` + methods.ts 的方法（`Search` GET、`GetTrackV2` POST、其余 GET）。不要去用非 pc / h5 的同名变体。
- 请求是否带 Cookie：`RequestService` 的 TTNet 封装会把 Electron session 里的 Cookie 自动合并进所有请求；源码没有把上述业务接口单独标为“必须登录”。建议实现时统一带上 `login-client` 现有会话的 Cookie（敏感/VIP 曲目、个人化结果依赖登录态）。

### 1.2 公共 query（`qishui-sign` 已自动补齐，不用手写）

`services/request/request.ts` 的 `getTTCommonParams()` 与 `requestHttp()` 会给每个请求加上：

| 参数 | 客户端取值 |
|---|---|
| `aid` | `386088`（`qishui-sign` 的 `DEFAULT_QUERY` 同样） |
| `app_name` | `luna_pc` |
| `region` / `geo_region` / `os_region` | `cn` |
| `sim_region` | 空串 |
| `device_id` | 客户端设备 ID（项目里由 `QISHUI_DEVICE_ID` / `deviceId` 提供） |
| `fp` | 默认等于 `deviceId` |
| `cdid` | 空串 |
| `iid` | 安装 ID（`QISHUI_INSTALL_ID`；`qishui-sign` 通过 `options.iid`） |
| `version_name` / `version_code` | 构建期常量（项目默认 `4.0.0` / `40000000`，`qishui-sign` 可用 `versionName` / `versionCode` 覆盖） |
| `channel` / `build_mode` | 客户端构建配置（`qishui-sign` 默认 `build_mode=master`） |
| `network_carrier` / `resolution` | 空串 |
| `ac` | `wifi` |
| `tz_name` | 本机时区 |
| `device_platform` / `device_type` / `os_version` | `windows`/`Windows` 或 `mac`/`MacOS`，系统版本 |

> 项目里直接用现有依赖 `qishui-sign/request` 的 `qishuiRequest` 即可：它按“默认公共参数 → `fp`/`version` 覆盖 → 业务 query”合并 URL，自动算 `X-Helios` / `X-Medusa`（GET/POST 都是），POST 还会对 body 做 `X-SS-STUB`（body MD5 大写）。可参考 `login-client.ts` 的 `defaultNativeRequester`。

### 1.3 Header

`RequestService.getDefaultHeaders()` 每次追加以下非签名头（可按同样取值）：

| Header | 值 |
|---|---|
| `x-luna-background-type` | 主窗口聚焦时 `foreground`（否则 `blur` / `minimize`） |
| `x-luna-is-background-req` | 聚焦 `0`，否则 `1` |
| `x-luna-is-local-user` | 已登录 `1`，游客 `0` |

`login-client.ts` 的 `fetchProfile` 已经在用：`{ 'x-luna-is-local-user': '1', 'x-luna-is-background-req': '0', 'x-luna-background-type': 'foreground' }`。POST 的 `content-type` 为 `application/json; charset=utf-8`。

### 1.4 响应包络、错误码、分页

- 所有接口返回一个 JSON 对象，公共字段：`status_code`（`0` 为成功）、`status_info`（含 `now`：Unix 秒，客户端用它校时；`log_id`；`status_msg`），再叠加各自的业务字段。源码里没有单独包一层 `data`。
- 源码中出现过的 `status_code`：`1000005` = 不可播放 / 未找到（`renderer/errors.ts` 映射 `notFound`；`services/player/v4/model.ts` 把它当 `UnplayableError`）；`1000016` = 登录态失效（`request.ts` 会清空用户信息）。其它非 0 一律按上游业务错误处理。
- 风控：`request.ts` 在响应头出现 `bdturing-verify` 时会弹验证码窗口，出现 `x-tt-verify-passport-decision` 时会走二次验证；纯 API 实现时遇到这两个响应头 / 非 0 `status_code` 应明确报错，不要静默返回空数据。HTTP 非 2xx 客户端直接抛错。
- 分页均为游标式：首页传 `cursor` 初值（搜索是 `'0'`，其余是 `''`），`has_more` 为真时下一页把 `next_cursor` 原样回传。**响应里没有 `total`**（歌单可用 `playlist.count_tracks`）。

## 2. 接口明细

### 2.1 `Search` — 搜索（歌曲 / 歌单 / 歌手 / 专辑）

- **GET** `https://api.qishui.com/luna/pc/search/{search_type}`
- 源码：`idl/goapi/main.ts:2944`；`services/request/methods.ts:91`（GET）；调用点 `renderer/pages/SearchContent.vue:28-41`。
- 契约里虽然还列了 POST 与 `/luna/search/...` 变体，PC 端只走 GET + `/luna/pc/`。

**Path 参数**

| 参数 | 说明 |
|---|---|
| `search_type` | `track`（歌曲）/ `playlist`（歌单）/ `artist`（音乐人）/ `album`（专辑）/ `all`（综合，PC 搜索默认打开）。`entity/search.ts` 还定义有 `user`、`video`、`listen_video`、`related_track`、`anniversary_2023`，Provider 用不到 |

**Query 参数**（`SearchRequestToRequestData` 把 `search_type` 放进 path，不进 query）

| 参数 | 类型 | 是否传 | 说明 |
|---|---|---|---|
| `q` | string | 必填 | 关键词（`SearchContent.vue` 传 `route.query.query`） |
| `cursor` | string | 必填 | 首页 `'0'`；`loadmore` 时取上一页 `result_groups[0].next_cursor` |
| `search_id` | string | 必填 | 一次搜索会话的 ID：`SearchContent.vue` 每次进入页面生成 `uuid.v4()`，翻页复用同一个 |
| `search_method` | string | 必填 | 客户端原样传 `route.query.type`，`SearchBox.vue` 写入的是 `input` / `sug` / `history`；直接调接口可传 `input` |
| `debug_params` | string | 必填（客户端传 `''`） | 调试参数 |
| `from_search_id` | string | 必填（可 `''`） | 首次 `''`；从“综合”结果点“查看所有”跳到具体 tab 时，传上一页的 `search_id` 做归因 |
| `search_scene` | string | 必填（客户端传 `''`） | 搜索场景 |
| `ab_param`、`scene_name`、`transit` | string / object | 可选 | 契约里有，`SearchContent.vue` 未传 |

> `qishui-sign` README 的示例里 query 也带了 `search_type`，属于冗余；客户端源码只把它放在路径里。

**响应关键字段（`SearchResponse`）**

| 字段 | 说明 |
|---|---|
| `result_groups[]` | 结果分组。`all` 会返回多个组；按类型搜索通常一个组 |
| `result_groups[].id` | 分组标识：`tracks` / `artists` / `albums` / `playlists` / `top_results` 等（`entity/search.ts` 常量） |
| `result_groups[].display_title` / `display_view_all` | 展示标题、是否显示“查看所有” |
| `result_groups[].has_more` / `next_cursor` | 分页：客户端看 `result_groups[0]` 的这两个字段 |
| `result_groups[].data[]` | 每项 `{ meta?, entity? }`；`entity` 里按类型出现 `track` / `artist` / `album` / `playlist` / `video` / `track_wrapper` 等（`SearchEntity`） |
| `extra.search_related_info` | 搜索相关推荐信息（播放上报用，可忽略） |
| `status_info.log_id` | 请求日志 ID |

**Provider 映射建议**：不要只认 `group.id`，遍历 `result_groups[].data[].entity` 取对应实体（歌曲取 `entity.track`，歌单取 `entity.playlist`，歌手取 `entity.artist`，专辑取 `entity.album`）。`Page<T>` 的 `page`/`pageSize` 用请求值，`hasMore` 取 `result_groups[0].has_more`，`total` 上游没给，可先用 `items.length`（或累积值）。

### 2.2 `GetTrackV2` — 歌曲详情 + 播放地址（VideoModel）+ 歌词

- **POST** `https://api.qishui.com/luna/pc/track_v2`
- 源码：`idl/goapi/main.ts:2151`；`services/request/methods.ts:89`（POST）；调用点 `services/player/v4/model.ts:121-133`（播放）、`libs/deeplink/handlers.ts:78-82`（外部唤起播放，最小参数）。
- 这是 PC 端 3.5.2 **唯一** 的曲目详情 / 播放地址来源：`getSong`、`getSongQualities`、`getSongUrl`、`getLyric` 都能从这一次响应里取。不要去找 `/luna/media`、`/luna/track_player` 之类（见第 6 节）。

**Body（JSON）** — `GetTrackV2RequestToRequestData` 把下列字段放 body（POST 时 `apiCaller` 会把同名 query 删掉，实际只发 body）：

| 字段 | 类型 | 是否传 | 说明 |
|---|---|---|---|
| `track_id` | string | 必填 | 曲目 ID |
| `media_type` | string | 必填 | 传 `'track'`（`MediaTypeTrack`；播放器用 `playable.media_type`） |
| `queue_type` | string | 必填（可 `''`） | 播放队列类型；deeplink 最小调用传 `''`，播放器传 `etParams.queue_type ?? ''`（如 `daily_mix`） |
| `limited_free_param` | object | 可选 | 限免场景参数 `{ from_other_queue, is_login_support, is_logout_support, ...limited_free_info }`，普通调用不传 |
| `need_show_diversion_anchor` | string | 可选 | 引导挂件，普通调用不传 |
| `extra_params` | string | 可选 | 扩展参数（仅 body） |
| `scene` | number/string | 可选 | `TrackV2Scene` 枚举（类型文件在还原包里缺失，普通调用不传） |
| `enable_refresh_api` | boolean | 可选 | 刷新接口开关 |
| `scene_name` | string | 可选 | 场景名，例如 `track_reco`（`qishui-sign` README 示例）；普通调用不传 |

**最小可用请求体**（来自 `deeplink/handlers.ts`）：

```json
{ "track_id": "<TRACK_ID>", "media_type": "track", "queue_type": "" }
```

**响应关键字段（`GetTrackV2Response`）**

| 字段 | 说明 |
|---|---|
| `track` | 曲目实体，见 §3.1（`id`、`name`、`duration`、`artists`、`album`、`bit_rates`、`vid`、`label_info`、`state` 等） |
| `lyric` | 歌词实体，见 §3.5（`content`、`translations.cn`、`lyric_contributor`），见下 |
| `track_player` | 播放信息 `PlayerInfo`，见 §3.6 |
| `track_player.video_model` | **JSON 字符串**，`JSON.parse` 后得到 `{ video_list: [{ main_url, backup_url, video_meta: { quality, bitrate }, encrypt_info?: { spade_a } }] }` |
| `track_player.video_model_type` | `1` 完整、`2` 试听（预览）、`3` 剪辑片段（`entity/media.ts` 常量 `VideoModelType_*`） |
| `track_player.expire_at` / 顶层 `expire_at` | 播放地址过期时间（响应里为数字；具体秒/毫秒以实测为准） |
| `track_player.url_player_info` | 兜底：当 `video_model` 为空时，这个 URL 可直接 GET 到 `RPCVideoModel`，取 `Result.Data.PlayInfoList[]` 的 `MainPlayUrl` / `BackupPlayUrl` / `Quality` / `Bitrate` / `PlayAuth`（`model.ts` 的 fallback 分支） |
| `risk_result`、`track_wrapper`、`my_artist_stats` | 风控结果 / 包装 / 我的歌手统计，Provider 可忽略 |

**歌词怎么取**（`renderer/components/LyricsView.vue:80-150`、`rendererTaskbarWidget/useWidgetLyric.ts`）：

- 上游没有单独的歌词接口，就是 `lyric.content` 一行行解析，**毫秒单位**：
  - LRC：`[mm:ss.ms]歌词文本`（`startTime = m*60*1000 + s*1000 + ms`）。
  - 逐字 KRC（源码注释叫 KRC）：行首形如 `[12340,3210]<12340,200>你<12540,300>好`，行头 `[startMs,durationMs]`，后面每个 `<wordStartMs,wordDurationMs>词` 按字数均分到每个字。
- `lyric.translations.cn`：与原文逐行对齐的 LRC 翻译文本（按行取 `]` 后内容）；`lyric.lyric_contributor?.user?.nickname` 是歌词贡献者。
- `track.vocal === 2` 表示纯音乐（无歌词时界面提示“纯音乐，请欣赏”）。
- 映射到项目 `Lyric`：`lines[].time` ← 行 `startMs`，`lines[].text` ← 去掉 `<...>` 标记后的文本；`raw.lrc` 可保留 `content`，`raw.tlyric` 可保留 `translations.cn`。

**音质与播放地址怎么选**（`services/player/v4/engine.ts:263-300`、`utils/quality.ts`、`player.ts:84-109`）：

1. `track_player.video_model` 解析出 `video_list`，每项带 `video_meta.quality`（如 `medium` / `higher` / `highest` / `lossless` …）和 `video_meta.bitrate`。
2. 客户端用 `getAvailableQuality(targetQuality, video_list, t => t.video_meta.quality)` 选：先精确匹配目标 quality；没有则按兜底列表 `['highest','medium']` 找（目标值在该列表里时从它的位置往后找，不在列表里时从头按 `highest` → `medium` 找）；仍然没有就取 `video_list[0]`。**请求参数里没有 `quality` 字段**，选档完全在本地做。
3. 可播档位以 `track.bit_rates[].quality` 为准（`player.ts` 的 `computeAvailableQualities` 会用会员音质列表过滤）。`bit_rates` 元素在还原源码的类型文件里缺失，代码只读取了 `.quality`，其它字段（如码率/大小）请以真实响应为准。
4. 选中的项：`main_url` 是主播放地址，`backup_url` 是备用；`bitrate` 即码率（bps）；`encrypt_info.spade_a` 是播放鉴权串（`PlayAuth`）。项目 `SongUrl` 需要 `url/size/format/expiresAt/br`，其中 `size` 与 `format` 不能从 `GetTrackV2` 的显式字段稳定拿到（源码未消费），需从音频流响应头/容器或另测补齐。
5. **加密注意**：不少音频是 CENC 加密的，`spade_a` 需要解码成 AES 密钥后才能解密播放（同目录 `SodaMusicExtractor` 的 README / `lib/spade.js` 记录了 `PlayAuth → decodeSpade → AES-CTR` 的链路）。客户端是把 `main_url` / `backup_url` 与 `spade_a` 一并交给播放/解密层处理的；若要当作普通直链返回给不处理 `spade_a` 的调用方，需要先确认该资源是否只是明文 URL 或另行解密。

### 2.3 `GetPlaylistDetail` — 歌单详情 + 曲目（游标分页）

- **GET** `https://api.qishui.com/luna/pc/playlist/detail`
- 源码：`idl/goapi/main.ts:1800`；`services/request/methods.ts:85`（GET）；调用点 `renderer/compositions/playlistDetailQuery.ts:27-55`、`pages/Playlist.vue`。

**Query 参数**

| 参数 | 类型 | 是否传 | 说明 |
|---|---|---|---|
| `playlist_id` | string | 必填 | 歌单 ID |
| `cursor` | string | 必填 | 首页 `''`；下一页 `next_cursor` |
| `count` | number | 必填 | 每页数量；PC 端传 `100`（Provider 的 `pageSize` 可映射到这里） |
| `user_id`、`type`、`only_need_media`、`only_need_media_id`、`sec_uid`、`feed_playlist_extra`、`feed_playlist_trigger`、`scene`、`media`、`sort_type`、`session_id`、`reverse`、`limited_free_scene`、`ab_param` | 混合 | 不传 | `playlist.ts` 的 `GetPlaylistDetailRequest` 声明了这些扩展字段（生成契约里部分标为必填），但 PC 调用点只传前三项（源码里 `@ts-expect-error`），其余由服务端默认 |

**响应关键字段（`GetPlaylistDetailResponse`）**

| 字段 | 说明 |
|---|---|
| `playlist` | 歌单实体，见 §3.4（注意字段名是 `title` / `desc`，不是 `name` / `description`） |
| `media_resources[]` | **PC 播放页实际渲染的曲目列表**。每项 `{ id, type, entity: { track?, track_wrapper?, video? } }`，页面用 `playableFromMediaResourceLike` 取 `entity.track ?? entity.track_wrapper?.track`；跨页按 `media_resources[].id` 去重 |
| `tracks[]` | 契约里同时声明的 `Track[]` 兼容字段，页面未用；取歌时可作 `media_resources` 的兜底 |
| `has_more` / `next_cursor` | 分页游标 |
| `session_id` | 会话 ID（契约声明为响应必返） |

**Provider 映射**：`PlaylistDetail.name` ← `playlist.title`；`description` ← `playlist.desc`；`trackCount` ← `playlist.count_tracks`；`coverUrl` ← `playlist.url_cover` 经 §3.7 拼出的 URL；`creator` ← `playlist.owner`（`id`、`nickname`）；`songs.items` ← `media_resources[].entity.track`（过滤掉 video），`songs.hasMore` ← `has_more`，`songs.total` 上游无值（可用 `count_tracks`）。`getPlaylistSongs` 单独分页时同样走这个接口，只转换曲目部分。

### 2.4 `GetArtistDetail` — 歌手详情

- **GET** `https://api.qishui.com/luna/pc/artists/{artist_id}`
- 源码：`idl/goapi/main.ts:994`；`services/request/methods.ts:107`（GET）；调用点 `renderer/pages/Artist.vue:45-53`。

**参数**

| 位置 | 参数 | 类型 | 是否传 | 说明 |
|---|---|---|---|---|
| path | `artist_id` | string | 必填 | 歌手 ID |
| query | `locate_item_id` | string | 客户端显式传 `''` | 定位项 |
| query | `user_id` | string | 可选 | 关联用户 ID，`Artist.vue` 未传 |

**响应关键字段（`GetArtistDetailResponse`）**

| 字段 | 说明 |
|---|---|
| `artist_info` | 歌手实体，见 §3.3（`id`、`name`、`url_avatar`、`artist_profile.intro`、`count_tracks`、`stats.count_collected`、`user.id`、`user_artist_type`、`state` 等） |
| `hot_tracks[]` | 热门单曲 `Track[]`（页面直接展示） |
| `hot_mvs[]`、`hot_albums[]` | 热门 MV / 专辑（页面展示 `hot_mvs` 与 `hot_albums`） |
| `has_more_tracks`、`has_more_albums`、`has_more_videos`、`has_more_playlists` | 是否还有更多 |
| `playlists[]`、`post_videos[]`、`on_sale_digital_album`、`my_artist_stats` 等 | 其它聚合信息，Provider 可忽略 |

**Provider 映射**：`Artist.avatarUrl` ← `artist_info.url_avatar` 拼 URL；`fansCount` ← `artist_info.stats.count_collected`（界面“粉丝”用的就是这个字段）；`briefDesc` ← `artist_info.artist_profile.intro`；`ArtistDetail.songCount` ← `artist_info.count_tracks`；`alias` 在源码消费处没有出现，需要时从 `artist_info` 原样透传原始对象再找对应字段。完整歌曲 / 专辑列表不等于 `hot_tracks` / `hot_albums`，要分别调下面两个接口。

### 2.5 `ListArtistTracks` — 歌手全部单曲

- **GET** `https://api.qishui.com/luna/pc/artists/{artist_id}/tracks`
- 源码：`idl/goapi/main.ts:2476`；`services/request/methods.ts:94`（GET）；调用点 `renderer/pages/ArtistTracks.vue:28-36`。

**参数**

| 位置 | 参数 | 类型 | 是否传 | 说明 |
|---|---|---|---|---|
| path | `artist_id` | string | 必填 | 歌手 ID |
| query | `cursor` | string | 必填 | 首页 `''` |
| query | `count` | string | 必填 | 页面传 `'50'`（注意是字符串） |
| query | `sort_type` | number | 可选 | `ArtistTrackSortType`：`0` Hot、`1` CopyrightStartTime、`2` CollectionCount（页面基础调用未传） |

**响应关键字段（`ListArtistTracksResponse`）**：`tracks[]`（`Track[]`）、`mvs[]`、`has_more`、`next_cursor`、`passthrough`。翻页把 `next_cursor` 回传为 `cursor`，`count` 保持不变。

### 2.6 `ListArtistAlbums` — 歌手专辑列表

- **GET** `https://api.qishui.com/luna/pc/artists/{artist_id}/albums`
- 源码：`idl/goapi/main.ts:2463`；`services/request/methods.ts:115`（GET）；调用点 `renderer/pages/Artist.vue:55-63`。

**参数**

| 位置 | 参数 | 类型 | 是否传 | 说明 |
|---|---|---|---|---|
| path | `artist_id` | string | 必填 | 歌手 ID |
| query | `cursor` | string | 必填 | 首页 `''` |
| query | `count` | string | 必填 | 页面传 `'50'` |

**响应关键字段（`ListArtistAlbumsResponse`）**：`albums[]`（`Album[]`）、`has_more`、`next_cursor`。翻页同 §2.5。

### 2.7 `GetAlbumDetail` — 专辑详情（含全部曲目）

- **GET** `https://api.qishui.com/luna/pc/albums/{album_id}`
- 源码：`idl/goapi/main.ts:968`；`services/request/methods.ts:86`（GET）；调用点 `renderer/pages/Album.vue:43-51`。

**参数**

| 位置 | 参数 | 类型 | 是否传 | 说明 |
|---|---|---|---|---|
| path | `album_id` | string | 必填 | 专辑 ID |
| query | `ignore_tracks` | boolean | 必填 | 页面传 `false`（要曲目）；传 `true` 则只要专辑信息 |

**响应关键字段（`GetAlbumDetailResponse`）**

| 字段 | 说明 |
|---|---|
| `album_info` | 专辑实体，见 §3.2：`id`、`name`、`url_cover`、`artists[]`、`release_date`（**Unix 秒**，页面 `dayjs(release_date * 1000)`）、`count_tracks`、`intro`、`pclines[]`、`stats.count_collected` |
| `tracks[]` | 专辑曲目 `Track[]`，**一次返回全部，没有游标分页** |

**Provider 映射**：`Album.publishTime` ← `release_date * 1000`；`songCount` ← `count_tracks`；`AlbumDetail.songs` ← `tracks` 全量（`hasMore=false`，`total=tracks.length`，`page=1`，`pageSize=tracks.length || 1`）；`description` 可用 `intro` 或 `pclines` 拼接。

### 2.8 `Sug` — 搜索联想（可选，非 `IProvider` 必需）

- **GET** `https://api.qishui.com/luna/pc/sug`
- 源码：`idl/goapi/main.ts:3139`；`services/request/methods.ts:90`（GET）；调用点 `renderer/components/SearchBox.vue:119-129`。

**Query**：`q`（关键词，必填）、`sug_scene=main`、`sug_search_id`（每次输入生成 `uuid.v4()`）。**响应**：`sugs[]`，界面取 `item.suggestion` 作为联想词。

### 2.9 `GetMyInfo` — 当前用户信息（已实现，仅备查）

- **GET** `https://api.qishui.com/luna/pc/me`
- 源码：`idl/goapi/main.ts:1618`；`services/request/methods.ts:83`（GET）；契约 `contract/me.ts`：请求仅可选 `includes`；响应 `my_info` 等。
- 项目 `src/providers/qishui/login-client.ts` 的 `fetchProfile()` 已经在调这个接口（`status_code === 0 && my_info` 且拿到 `sessionid` 才算登录成功），无需重复实现。

## 3. 响应实体字段（源码实际消费到的）

> `idl/goapi/entity/` 里 `track.ts`、`album.ts`、`artist.ts`、`playlist.ts`、`common.ts` 是纯类型文件，Vite 构建时被擦除、未进 sourcemap，还原目录里缺失；以下字段来自契约文件的接口引用 + 页面/播放器/工具函数的真实取值，均为源码可验证的字段。标 `?` 的不保证每首/每个实体都有。

### 3.1 `Track`

| 字段 | 说明 |
|---|---|
| `id` | 曲目 ID（string） |
| `name` / `sub_name?` | 歌名 / 副标题 |
| `media_type` | 媒体类型，曲目为 `track`（`entity/media.ts: MediaTypeTrack`）；播放 key = `${media_type}-${id}` |
| `duration` | 时长，**毫秒**（`playableFromTrack` 原样传 `duration`） |
| `album` | `{ id, name, url_cover: URLInfo, ... }` |
| `artists[]` | `ArtistLink[]`：`{ id, name, user_info? }`（`ArtistLink.vue` 用到 `id`/`name`/`user_info`） |
| `vid` | 播放资源标识；本地缓存 resourceId = `${vid}_${isPreview ? 'P' : 'F'}_${quality}` |
| `bit_rates[]` | 可用音质列表，代码只消费 `[].quality`（如 `higher`/`highest`/`lossless`） |
| `status` | 状态码 |
| `stats` | 统计信息 |
| `label_info` | 版权/标签（`only_vip_playable`、`only_vip_download`、`on_sale` 等） |
| `preview?` | 试听信息；`limited_free_info?` 限免信息；`digital_track_info?` 数字专辑信息 |
| `state?.is_collected` | 当前用户是否已收藏 |
| `song_maker_team?` | 创作团队：`lyricists[] / composers[]` 每项含 `name` |
| `vocal?` | 人声标识，`2` = 纯音乐 |
| `colors?` | 播放器取色 |
| `chorus?` | 副歌信息（`start`/`duration`） |

### 3.2 `Album`

| 字段 | 说明 |
|---|---|
| `id`、`name` | 专辑 ID / 名称 |
| `url_cover` | 封面 `URLInfo` |
| `artists[]` | 歌手 `ArtistLink[]`（`id`、`name`…） |
| `release_date` | 发行时间，**Unix 秒**（页面 `* 1000` 后格式化） |
| `count_tracks` | 曲目数 |
| `intro` | 专辑简介（`Album.vue` 的 `DetailHeader desc`） |
| `pclines[]` | 发行信息多行文案（页面逐行展示，通常是发行时间/厂牌等） |
| `stats?.count_collected` | 收藏数 |
| `state?.is_collected` | 是否已收藏 |
| `digital_album_info?` | `{ sale_period, count_purchased, online_date }` 数字专辑售卖信息 |

### 3.3 `Artist`（`artist_info`）

| 字段 | 说明 |
|---|---|
| `id`、`name` | 歌手 ID / 名称 |
| `url_avatar` | 头像 `URLInfo`（`Artist.vue` 传给 `SpringCover`） |
| `artist_profile?.intro` | 简介 |
| `count_tracks` | 单曲数（页面“N 首歌”） |
| `stats?.count_collected` | 被关注数（页面“粉丝”） |
| `state?.is_collected` / `state?.follow_status` | 收藏 / 关注状态 |
| `user?.id` | 关联用户 ID（有关联时页面才显示关注关系入口） |
| `user_artist_type` | 用户歌手类型（`entity/user_artist.ts: UserArtistType`） |

### 3.4 `Playlist`

| 字段 | 说明 |
|---|---|
| `id` | 歌单 ID |
| `title` | 歌单标题（**不是 `name`**） |
| `desc` | 描述（**不是 `description`**） |
| `url_cover` | 封面 `URLInfo` |
| `count_tracks` | 曲目总数 |
| `owner` | 创建者 `UserBrief`：`{ id, nickname, thumb_avatar_url?, ... }` |
| `user_artist_info?.artist_brief` | 若创建者是音乐人，页面优先显示其歌手名/头像 |
| `stats?.count_collected` | 收藏数 |
| `type` | 歌单类型（`Playlist.vue` 用 `type === 4` 禁用收藏按钮等） |
| `is_private` | 是否隐私歌单 |
| `state?.is_collected` | 是否已收藏 |

### 3.5 `TrackLyrics`（`GetTrackV2Response.lyric`）

| 字段 | 说明 |
|---|---|
| `content` | 歌词正文：LRC 或逐字 KRC 文本（见 §2.2 的解析规则） |
| `translations?.cn` | 中文翻译，逐行 LRC |
| `lyric_contributor?.user?.nickname` | 歌词贡献者昵称 |

### 3.6 `PlayerInfo` 与 `VideoModel`

`track_player`（`entity/media.ts: PlayerInfo`）：

| 字段 | 说明 |
|---|---|
| `media_id` | 媒体 ID |
| `video_model?` | JSON 字符串，需再 `JSON.parse` |
| `video_model_type?` | `1` 完整 / `2` 预览试听 / `3` 片段（`VideoModelType_*`） |
| `url_player_info?` | 兜底播放信息 URL |
| `expire_at?` | 过期时间 |
| `audio_effects?` | 音效资源表 `Record<string, string>` |

`JSON.parse(video_model)` 后（播放器 `engine.ts` 与 `model.ts` fallback 分支消费的字段）：

```jsonc
{
  "video_list": [
    {
      "main_url": "https://...",      // 主播放地址
      "backup_url": "https://...",    // 备用地址（可选）
      "video_meta": { "quality": "higher", "bitrate": 320000 },
      "encrypt_info": { "spade_a": "..." } // 可选；播放鉴权 PlayAuth
    }
  ]
}
```

`url_player_info` 兜底响应（`RPCVideoModel`）字段：`Result.Data.PlayInfoList[]`，每项 `MainPlayUrl`、`BackupPlayUrl`、`Quality`、`Bitrate`、`PlayAuth`；播放器映射为 `main_url` / `backup_url` / `video_meta.quality` / `video_meta.bitrate` / `encrypt_info.spade_a`。

### 3.7 `URLInfo` 与封面 URL 拼法

`URLInfo`（`entity/common.ts`，源码 `utils/image.ts` 消费）：`{ uri?, urls?: string[], template_prefix?, template? }`。

客户端 `getImageUrl(urlObj, { width, height })` 的规则（`utils/image.ts:16-45`）：

- 有 `uri` 时：`${urls[0]}${uri}~${template_prefix ? `${template_prefix}-crop-center:${w}:${h}.jpg` : `c5_${w}x${h}.jpg`}`
- 只有 `urls[0]` 时：直接返回 `urls[0]`
- 默认 `400×400`；PC 界面常用 200（搜索单元格）/ 800（专辑网格）/ 1080（导出工具）。

## 4. 音质 key 对照（上游 key ≠ 项目 `QualityLevel`）

上游没有 `low/standard/high/...` 这组值，`GetTrackV2` 请求也不带音质参数；音质只是 `video_list[].video_meta.quality` 与 `track.bit_rates[].quality` 里的字符串。源码里可见的 key：

| 上游 key | 含义（源码出处） |
|---|---|
| `medium` | 标准音质（`player/qualityDefaults.ts`） |
| `higher` | 默认偏好音质（`DEFAULT_QUALITY = 'higher'`，源码未给中文名） |
| `highest` | 极高音质（`qualityDefaults.ts`） |
| `lossless` | 无损音质（`SoundQualityPanel.vue`） |
| `hi_res` | 录音室音质（`SoundQualityPanel.vue`；也可能作为音效） |
| `spatial` | 全景声（`SoundQualityPanel.vue`；也可能作为音效） |

兜底音质列表只有 `highest`、`medium`（`qualityDefaults.ts` 的 `FALLBACK_QUALITIES`）。实现时请在上游 key 与项目 `QualityLevel`（`low/standard/high/lossless/hires/dolby/master`）之间做显式映射表，不要直接把项目值当上游值传/比；具体哪些档位实际下发，以 `bit_rates` / `video_list` 真实响应为准。

## 5. 实现提示（按方法）

- **搜索相关 4 个方法**：同一接口换 `search_type`（`track` / `playlist` / `artist` / `album`），响应按 `entity` 类型取。`search_id` 每次新搜索生成 UUID，翻页复用；`cursor` 从响应 `result_groups[0].next_cursor` 取。
- **歌曲相关 4 个方法**：一次 `GetTrackV2` 就同时有 `track`、`lyric`、`track_player`；把响应缓存一小段时间（播放地址有 `expire_at`）即可复用为详情 / 音质 / 播放 / 歌词。`getSongQualities` 读 `track.bit_rates[].quality`；`getSongUrl` 解析 `video_model` 后按第 2.2 的规则选档，注意 `spade_a` 加密。
- **歌单**：PC 端曲目主要从 `media_resources[].entity.track`（或 `track_wrapper.track`）取，而不是只读 `tracks`；`playlist.title` 才是名称；跨页去重按 `media_resources[].id`。`count=100` 是客户端取值，可按传入 `pageSize` 调整。
- **歌手**：详情里的 `hot_tracks` / `hot_albums` 只是热门聚合；全部歌曲用 `ListArtistTracks`，全部专辑用 `ListArtistAlbums`，两者都是 `cursor`/`count` 游标分页，首页 `cursor=''`。
- **专辑**：`ignore_tracks=false` 时 `tracks` 全量返回，直接作为 `getAlbumSongs` 结果，无需分页。
- **请求层**：沿用 `qishui-sign/request` 的 `qishuiRequest({ path, method, query, body, deviceId, cookie, headers })`；它已处理公共参数、`X-SS-STUB` 与双签名。Cookie 从 `login-client` 的 Cookie 罐导出（`exportSession().cookie`），当前 provider 里 `login` 字段是 `private`，实现业务客户端时需要把会话访问暴露出来或把业务调用并进同一客户端。

## 6. 未采用 / 易混淆的路径（不要接）

| 路径 | 为什么不选 |
|---|---|
| `/luna/track`、`/luna/track_v2`（非 pc）、`/luna/h5/track`、`/luna/h5/track_v2`、`/luna/track_for_bell`、`/luna/ug/track/info` | 同一 IDL 的非 PC / H5 变体或未被 PC `methods.ts` 暴露；PC 播放器只调 `GetTrackV2` → POST `/luna/pc/track_v2` |
| `/luna/media`、`/luna/media_v2`、`/luna/media-player`、`/luna/pc/media-player`、`/luna/track_player`、`/luna/player`、`/luna/{id}/player`、`/luna/media_mapping`、`/luna/mcheck` | `MGetMedia(V2)`、`GetTrackPlayerInfo`、`GetPlayerInfo(V2)` 等都没有进入 PC 的 `idlMethods`；`GetMediaPlayer` 虽在表里，但仅用于播放中取媒体信息，不是取歌曲详情/播放地址的入口 |
| `/luna/search/{type}`（非 pc）、`/luna/h5/search/{type}`、`/luna/flow/search/{type}`、`/luna/search-categories`、`/luna/search-block`、`/luna/suggest-words/{type}` | PC 搜索页只走 `Search` → GET `/luna/pc/search/{type}`；`FlowSearch` / `Search2023` 等不在 `methods.ts` 里 |
| `/luna/playlist/search`、`/luna/playlist/detail`（非 pc）、`/luna/h5/playlist/detail`、`/luna/flow/playlist/detail`、`/luna/flow/album/detail`、`/luna/flow/artist/music` 等 `/luna/flow/...` | 歌单内搜索、H5 与新版 Flow 接口均未被 PC 端的歌单 / 歌手 / 专辑页调用 |
| `/luna/artists/{id}`、`/luna/artists/{id}/tracks`、`/luna/artists/{id}/albums`（非 pc）、`/luna/h5/artists/{id}`、`/luna/h5/albums/{id}`、`/luna/albums/{id}`（非 pc） | 同上，PC 请求层优先 `/luna/pc/` 变体 |
| `GetRelatedTracks`、`GetRelatedMedia`、`Feed*`、`Discover*`、`GetMyPlaylists`、`Collect*`、`FollowUser`、评论、会员、数字专辑、视频等 | 这些在 `methods.ts` 中确有使用，但属于推荐流、个人收藏、互动、商业化、MV，不在 `IProvider` 待实现的搜索/歌曲/歌单/歌手/专辑能力里，本次不纳入 |

## 7. 依据文件（相对 `D:\Download\SodaMusic\restored\win-3.5.2\src\src\`）

| 用途 | 文件:行 |
|---|---|
| IDL 路径定义（9 个接口） | `idl/goapi/main.ts:968`（GetAlbumDetail）、`:994`（GetArtistDetail）、`:1618`（GetMyInfo）、`:1800`（GetPlaylistDetail）、`:2151`（GetTrackV2）、`:2463`（ListArtistAlbums）、`:2476`（ListArtistTracks）、`:2944`（Search）、`:3139`（Sug） |
| PC 实际使用的 IDL 与 HTTP 方法 | `services/request/methods.ts:83,85,86,89,90,91,94,107,115` |
| 路径选择、域名、公共 query、默认 Header、风控响应头 | `services/request/request.ts:31-75,109-162` |
| 请求字段与 transfer 规则（contract） | `idl/goapi/contract/search.ts`、`track.ts:87-122`、`playlist.ts:118-160`、`artist.ts`、`album.ts`、`media.ts` |
| 响应字段（entity，部分类型文件缺失，取实际消费处） | `idl/goapi/entity/search.ts:302-419`、`media.ts:257-271`、`entity/search.ts` 的 `SearchType*` 常量 |
| 搜索页面调用 | `renderer/pages/SearchContent.vue:28-41,226-234` |
| 搜索类型 tab / 联想 | `renderer/pages/Search.vue`、`renderer/components/SearchBox.vue:97-129` |
| 歌单详情调用与页面 | `renderer/compositions/playlistDetailQuery.ts:27-55,112-121`、`renderer/pages/Playlist.vue` |
| 歌手 / 单曲 / 专辑页面调用 | `renderer/pages/Artist.vue:45-63`、`ArtistTracks.vue:28-36`、`Album.vue:43-51` |
| 播放取地址与选档 | `services/player/v4/model.ts:121-190`、`services/player/v4/engine.ts:263-300`、`services/player/utils/quality.ts`、`services/player/player.ts:84-109` |
| 歌词解析 | `renderer/components/LyricsView.vue:80-150`、`rendererTaskbarWidget/useWidgetLyric.ts` |
| 音质 key / 名称 | `services/player/qualityDefaults.ts`、`renderer/components/SoundQualityPanel.vue:64-99`、`renderer/compositions/quality.ts` |
| 封面 URL 拼法 | `utils/image.ts:16-45` |
| 最小 GetTrackV2 调用 | `libs/deeplink/handlers.ts:78-82` |
| PlayAuth 解码 / 加密说明 | `D:\Download\SodaMusic\SodaMusicExtractor\README.md`、`lib\spade.js`、`lib\media.js` |
| 项目现有登录请求方式 | `src\providers\qishui\login-client.ts`（`fetchProfile` 调 `/luna/pc/me`，`qishuiRequest` 来自 `qishui-sign/request`） |
