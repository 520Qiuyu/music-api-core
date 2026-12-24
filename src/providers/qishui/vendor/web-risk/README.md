# Web 风险脚本副本

这两个文件是汽水音乐 4.0.0 主页面（`main.html` 及其 `_SdkGlueInit`）实际加载的公开网页 SDK，用于为 `/passport` 请求计算风险参数。当前项目以 `paths: ['/passport']` 初始化这两份脚本时，实测追加的是 44 字符 `a_bogus`，没有追加 `msToken`。它们不是 `qishui-sign` 包内的原生 `bdms.node`，也不读取账号 Cookie。

| 本地文件 | 原始地址 | SHA-256 |
|---|---|---|
| `sdk-glue-1.0.0.36.js` | `https://lf-headquarters-speed.yhgfb-cn-static.com/obj/rc-client-security/web/glue/1.0.0.36/sdk-glue.js` | `42f03c3d8f25c3b4f8c499b456999377b1a9d7c5238a0a95d252d6a64ae91b13` |
| `bdms-1.0.0.41.js` | `https://lf-headquarters-speed.yhgfb-cn-static.com/obj/rc-client-security/web/stable/1.0.0.41/bdms.js` | `dd918a8d2028d68b47407e205eae01d9d674daa51013bc6c5efc0573e4b0a8e0` |

来源：本机 4.0.0 客户端 `offlineCacheRules.ts` 的缓存列表，以及 2026-12-24 从对应公开 CDN 地址读取的文件。文件保持原样。项目默认由 `src/web-risk-node.cjs` 在 Node 的 jsdom 窗口里直接执行本地副本，不需要再访问 CDN；旧版 `src/web-risk.cjs` 用 Chromium 时，`sdk-glue.js` 可能从其官方 CDN 拉取配套脚本。

7×24 小时挂机、升级客户端或用于其他产品前，应重新核对版本、许可及 SDK 行为。本项目只把生成的请求 URL/body 交回 Node，不让这个临时浏览器读取用户浏览器配置或直接持有业务登录态。
