# 系统结构

**English summary.** The H5 reader uses one report format across the offline demo, browser-only guest lookups and authenticated deployments. The Node.js service handles sign-in, checks repository access again before each private report and streams progress. Optional analysis uses public data. The browser renders the report and exports PNG posters.

项目采用原生 ES 模块，运行和构建使用 Node.js 22.9 或更高版本，无需安装第三方 npm 依赖。开发时先看[浏览器入口](../public/app.mjs)如何选择查询方式，再看[年报统计模块](../server/report.mjs)如何生成统一的报告数据。

## 请求从哪里发出

| 运行方式 | 入口和执行位置 |
| --- | --- |
| 离线演示 | `npm run demo` 把页面、素材和[示例数据](../public/demo.mjs)打包到 `demo.html`，在浏览器中阅读和导出。 |
| 纯静态站点 | `npm run build:pages` 输出 `dist/pages`。[构建脚本](../build-site.mjs)把年报统计模块复制到静态目录。[访客模块](../public/guest.mjs)直接从浏览器查询 GitHub 公开数据，不接受令牌或私有仓库选择。 |
| 常驻 Node 服务 | `npm start` 启动 [server.mjs](../server.mjs)，默认地址为 `http://127.0.0.1:4178`。同一进程提供静态页面和接口。未配置登录且本机直接访问时可用 `GET /api/public-report`，由本机代查公开数据。 |
| Vercel | `npm run build:vercel` 生成静态资源和函数。[函数入口](../cloud-handler.mjs)仅转发指定的登录、查询和退出路由。配置不齐时只开放会话能力查询，访客直接连 GitHub。函数不提供匿名代理和注册向导。 |

除离线和纯静态入口外，页面启动时用 `GET /api/session` 查询登录状态、可用生成方式、安装入口和分享地址。界面据此展示选项。每个受保护的接口还会单独检查会话和请求来源。

Vercel 入口还会根据[平台请求头](https://vercel.com/docs/headers/request-headers#x-vercel-ip-country)提供可选的 `region` 字段，只含默认语言和可用的时区。中国大陆使用 `zh` 与 `Asia/Shanghai`，其他地区使用 `en` 与访问地时区。[语言模块](../public/locale.mjs)在缺少地区信息时按设备时区判断，链接和本地偏好只覆盖语言。年份选择、主报告和扩展统计共用同一时区。常驻 Node 服务不读取这些请求头。

## 登录与会话

1. 页面将年份、时区、语言和报告模式带到 `GET /auth/github`。[认证模块](../server/auth.mjs)生成随机 `state` 和 PKCE 验证值，使用 S256 挑战值跳转到 GitHub。
2. `GET /auth/callback` 校验登录流程和 `state`，由服务器交换授权码。服务端沿用发起时的模式。公开版可以直接使用 GitHub App 登录，无需安装。常驻 Node 服务也兼容无额外 scope 的 OAuth App。需要选择私有仓库时必须建立 GitHub App 完整版会话。
3. 页面收到回跳后重新查询会话。登录流程最长 10 分钟，用户会话最长 30 分钟。Cookie 使用 `HttpOnly` 和 `SameSite=Lax`，HTTPS 下增加 `Secure`。

常驻服务默认以随机 Cookie 标识查找内存记录，重启会丢失会话，适合单进程部署。启用登录的 Vercel 部署使用独立的 `SESSION_SECRET`，通过 AES-256-GCM 加密并验证短期 Cookie，绑定站点来源、应用配置和 Cookie 用途。不同函数实例可恢复同一会话，但运行中的任务和即时失效记录仅保存在各自实例中。

`POST /api/logout` 清理当前浏览器的 Cookie 并中止本实例中该会话的任务。其他实例上已复制的 Cookie 可能继续有效至过期。撤销 GitHub 授权和处理异常披露的步骤见[数据与隐私](privacy.md)及[安全问题报告](../SECURITY.md)。

## 一份年报如何生成

### 1. 确定仓库范围

公开版直接请求 `GET /api/report`。服务器从令牌确认账号，不接受客户端指定另一个登录身份。加入私有仓库需要额外两步。

- `GET /api/private-repos` 调用[安装范围检查](../server/installations.mjs)。使用当前用户令牌查询 `/user/installations` 和 `/user/installations/{id}/repositories`，只接受应用标识一致、未暂停、仅拥有 Metadata 与 Contents 两项只读权限的安装。候选仓库必须标记为 `private: true`，可能包括组织内部仓库。选择页收到仓库 ID 和名称，默认不勾选。
- `POST /api/full-report` 用 JSON 正文提交 `{"ids":[1,2]}` 这样的选择，限 1 至 100 个互异的正整数 ID。服务器在生成前重新查询可见范围，以当前结果解析仓库名称。只要有一个 ID 无法确认，就返回 `409 selection_changed`，要求重新选择。

### 2. 收集和统计提交

[统计模块](../server/report.mjs)通过 GitHub 提交搜索按作者和日期查找公开提交。结果过多时拆分日期区间，受 GitHub 索引、默认分支和分页预算限制。私有仓库通过所选仓库的提交列表读取默认分支记录，轮流推进各仓库的分页。

- 同一 SHA 只计一次。多个仓库同时包含该提交时，归属优先级依次考虑私有仓库、本人名下仓库、非 Fork 仓库。这也能保留后续分享时所需的私有标记。
- 按作者时间换算到请求的时区，筛选目标年份，汇总月份、小时、最忙一天和连续活跃天数。日历按午夜分日。仅在比较最晚一次提交时，以凌晨 4 点为新一天的起点，展示时保留实际日期和时刻。
- 语言分布按仓库主语言归类并累计提交数。未能补全的语言归入「其他」。提交统计不读取源文件或差异正文。
- 若部分分页、语言补全等步骤受限，已有可信结果时会通过 `partial` 和 `warnings` 说明缺口。无法确认当年是否有提交时会返回错误，避免把查询失败展示成零提交。

### 3. 传递进度和结果

主报告接口支持普通 JSON。页面请求 `Accept: application/x-ndjson` 时，服务器按行发送进度。进度阶段限定为 `permissions`、`profile`、`public`、`private`、`languages`、`summary`，附带的计数仅允许 `pages`、`repos`、`total`，进度行不发送仓库名。

首条进度发出前仍可能收到普通 JSON 错误。开始传输后 HTTP 状态已经固定，[浏览器解析器](../public/progress.mjs)还需检查最后一行的 `type`、`status` 和 `data`。例如流中途失去授权时，HTTP 200 响应也可以以 `type: "error"`、`status: 401` 结束。

同一实例的同一会话一次只生成一份主报告。公开查询和包含私有仓库的查询分别设有 60 秒和 85 秒的外层时限。连接关闭时服务器使用 `AbortSignal` 取消任务。单项查询可能更早达到自己的时限。

## 公开扩展分析

已登录的真实报告打开后，浏览器分开请求各项分析。它们经[扩展接口](../server/extras.mjs)调用，使用当前会话，不接收私有仓库选择。同一实例对同一会话的同一路由限制为一次一个请求。页面切换报告时取消旧请求，收到响应后核对账号和适用的年份、时区。

| 路由 | 触发方式和口径 |
| --- | --- |
| `POST /api/history` | 自动加载。[历年统计](../server/history.mjs)按 GitHub 贡献日历和仓库维度过滤公开记录。贡献日和主报告按作者时间统计的提交日可能不同。 |
| `POST /api/impact` | 自动加载。[影响力分析](../server/impact.mjs)汇总个人公开原创项目、Star、协作和外部贡献。收藏另以匿名请求查询，当前累计数与年内活动分开呈现。 |
| `POST /api/lines` | 用户点选。[行数分析](../server/impact.mjs)查询公开默认分支历史中本人的新增和删除行数，包含符合条件的文档等变更。 |
| `POST /api/badges` | 用户点选。[徽章模块](../server/badges.mjs)先确认当前账号，再以不带令牌的请求读取公开成就页。解析结果受 GitHub 网页结构和个人展示设置影响。 |

## 阅读与分享

[章节模块](../public/book.mjs)和[故事模块](../public/story.mjs)负责呈现年报。[勋章](../public/awards.mjs)、[统计图表与粉丝记录](../public/stats.mjs)、[建议与设备端来信](../public/insights.mjs)在浏览器中处理。用户主动记录的粉丝数保存在该设备的站点存储里。

[海报模块](../public/poster.mjs)先处理分享用数据，隐藏私有或无法确认公开的项目名，再通过 Canvas 导出 PNG。海报可以保留合并统计数字。二维码只指向站点 HTTPS 根地址，不包含这份报告的访问链接。

## 开发与部署检查

使用 `npm test` 运行测试。发布前可执行 `npm run check:release` 检查本地配置及静态文件，再用 `npm run package:source` 按文件清单打包源码。离线检查无法验证 GitHub 上的应用可见性、回调地址或实际代理日志。配置步骤和上线检查见[部署指南](deployment.md)。
