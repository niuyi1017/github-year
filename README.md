# GitHub 我的代码年报

简体中文 · [English](README.en.md) · [生成我的年报](https://github-year-in-code.vercel.app/?lang=zh) · [免登录体验](https://github-year-in-code.vercel.app/?demo=full&lang=zh) · [自己部署](docs/deployment.md)

[![CI](https://github.com/niuyi1017/github-year/actions/workflows/ci.yml/badge.svg)](https://github.com/niuyi1017/github-year/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-98dfbe)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22.9%2B-80c9fc)](package.json)

哪一天写下的提交最多？哪个项目陪你走过最多个年头？今年参与了哪些开源项目？这是一份可以在手机上滑动翻阅的 GitHub 年报。用 16 个章节回顾今年，也向前翻一翻自己的公开贡献历史。

喜欢这份年报？欢迎到 [GitHub 仓库](https://github.com/niuyi1017/github-year) 查看源码，给项目点个 **Star**。

![像素风格的代码年报首页，戴耳机的黑猫在夕阳下使用笔记本电脑](docs/cover.png)

**只想看自己的年报？** 打开[公网版](https://github-year-in-code.vercel.app/?lang=zh)，选年份并用 GitHub 授权。访客无需自行创建应用。默认只统计公开提交，私有仓库需要另行选择。分享前请查看[数据与隐私](docs/privacy.md)。

**想在本地运行？** 安装 Node.js 22.9 或更高版本，执行以下命令。项目没有需要另外安装的 npm 依赖。

```sh
git clone https://github.com/niuyi1017/github-year.git
cd github-year
npm run local
```

打开[本机示例](http://127.0.0.1:4178/?demo=full&lang=zh)就能体验全部章节。也可以直接在浏览器打开下载到本机的 [demo.html](demo.html)。两者都使用模拟数据。

## 这一年能看到什么

| 章节 | 主题 |
| --- | --- |
| 01–04 | 初次相遇、年度足迹、日常节奏、最忙的一天 |
| 05–08 | 最晚的一次提交、你创造的世界、星光收藏、走进开源 |
| 09–12 | 一起写代码的人、代码之外、代码的颜色、你的影响力 |
| 13–16 | 成就收藏馆、那些年、刷新纪录、年度称号 |

年报有 50 枚站内勋章、12 种像素形象和 3 款 PNG 海报，可分别分享年度数据、开发者生涯和成就册。勋章依据能核实的数据解锁，与 GitHub 官方徽章分开展示。

| 你创造的世界 | 成就收藏馆 | 那些年 |
| :---: | :---: | :---: |
| ![示例项目排名](docs/private-projects.png) | ![原创勋章](docs/trophies.png) | ![公开贡献趋势](docs/timeline.png) |

以上截图均为虚构的 Luna 账号。对比[阅读页](docs/private-projects.png)与[导出海报](docs/anonymous-share.png)，可以看到分享时私有项目名如何隐藏。

## 项目文档

| 如果你想了解 | 查看 |
| --- | --- |
| 如何搭建自己的站点、配置回调和排查授权问题 | [部署指南](docs/deployment.md) · [配置模板](.env.example) |
| 数据流向、存储方式与授权撤销 | [隐私说明](docs/privacy.md) · [安全问题报告](SECURITY.md) |
| 从哪里开始读代码、如何提交修改 | [系统结构](docs/architecture.md) · [贡献指南](CONTRIBUTING.md) · [行为准则](CODE_OF_CONDUCT.md) |
| 新版改动和素材来源 | [更新日志](CHANGELOG.md) · [插画与字体](docs/art.md) · [第三方声明](THIRD_PARTY_NOTICES.md) |

## 生成年报

未配置应用的 Vercel 站点和纯静态版可以输入用户名查询公开提交。以下步骤适用于启用 GitHub 授权的站点。

1. 在首页选年份，点「生成我的年报」。首次用 GitHub 登录，授权返回后自动统计公开提交。公开版无需安装应用。
2. 私有仓库可在首页打开「包含私有仓库」，也可在公开报告中点「加入私有仓库」。首次安装建议选择 **Only select repositories**。回到年报刷新列表，勾选本次想统计的仓库，再点「生成完整版年报」。组织仓库可能需要管理员批准。
3. 生成时可以看到已读取的提交页数和仓库语言统计进度，也可以随时取消。若 GitHub 限流或只返回部分数据，报告会提示统计范围。右上角可切换中英文，无需重新请求 GitHub。
4. 登录版会在后台补齐公开历史和影响力。需要时再点击读取公开代码增删行数或本人可见的 GitHub 徽章。加入私有仓库只影响年度主统计及据此生成的内容。账号扩展统计始终只计公开记录。

**运营方只需为站点注册一次 GitHub App**，安装范围选 **Any account**。访客无需注册应用、填写密钥或粘贴令牌。独立部署者需为自己的站点注册应用。部署到 Vercel 可以先启用公开查询，再按[部署指南](docs/deployment.md)接入授权。

### 部署方式

- **Vercel** 支持完整流程。执行 `npm run build:vercel`，用已登录且绑定正确项目的 Vercel CLI 运行 `vercel deploy --prebuilt --prod`。在配置 GitHub App 之前，访客可以输入 GitHub 用户名查公开提交，数据在浏览器内处理。
- **GitHub Pages 或 Cloudflare Pages** 使用 `npm run build:pages` 生成的 `dist/pages/`。支持公开查询与模拟年报。此版本没有登录后端，无法统计真实私有仓库。不要上传项目根目录。
- **常驻 Node 服务** 在 HTTPS 反向代理后执行 `npm run check:release` 和 `npm start`。此部署方式使用进程内会话，适合单进程运行。

## 使用入口

- [自动选择语言和时区](https://github-year-in-code.vercel.app/) · [中文](https://github-year-in-code.vercel.app/?lang=zh) · [English](https://github-year-in-code.vercel.app/?lang=en)。公网版在中国大陆默认使用简体中文和北京时间，其他地区默认使用英文和访问地时区。链接指定的语言优先，其次是你在本机选过的语言。切换语言不会改变统计时区。
- 在首页「数据与隐私」中可查看实际时区。静态版、离线示例或无法获取访问地区时，页面根据设备时区选择默认值。无法判断时使用英文和 UTC。
- [本机首页](http://127.0.0.1:4178/?lang=zh) · [公开版示例](http://127.0.0.1:4178/?demo=1&lang=zh) · [完整版示例](http://127.0.0.1:4178/?demo=full&lang=zh) · [英文示例](http://127.0.0.1:4178/?demo=full&lang=en)。示例均使用模拟数据。
- [离线示例](demo.html)可直接在浏览器打开。它只使用模拟数据，支持切换语言、统计范围、年份和导出海报。
- **配乐试听** 打开年报后，点击右上角的音符播放[《提交之后》](public/audio/after-the-commit.mp3)。再点一次暂停。翻页和切换语言时音乐会接着播放。离线示例已内嵌配乐。
- 手机可上下或左右滑动翻页，桌面支持方向键、滚轮和底部导航。点选热力图和柱形图可看详情。末页可选择海报并保存 1080 × 1860 PNG。

### 在本机启动

需要 Node.js 22.9 或更新版本，无需安装第三方依赖。在项目根目录运行以下命令。

```sh
npm run local
```

终端显示「GitHub 年度报告已启动」后，打开本地应用。未配置授权时，公开版允许在本机输入 GitHub 用户名试用。匿名请求受 GitHub 配额限制。

### 首次连接个人 GitHub App

1. 在首页打开「包含私有仓库」，点击「生成我的年报」→「启动本机注册向导」。向导只在未配置授权且通过 `npm run local` 启动的默认本机地址启用。命令行也可以单独运行 `npm run setup`。向导创建的应用仅供本机使用。
2. 按提示在同一浏览器内进入 GitHub，给应用命名并确认创建。向导使用 [GitHub App Manifest](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest)，只允许个人账号安装，关闭 Webhook。临时服务仅监听 127.0.0.1 的 4179 端口，链接一次有效，10 分钟过期。
3. [确认注册后](https://docs.github.com/en/rest/apps/apps#create-a-github-app-from-a-manifest)，向导只将应用标识、客户端 ID 和客户端密钥保存至新建的 `.env`，不保存 PEM 或 Webhook 密钥，不会覆盖已有文件。网页向导会在进程内启用新配置，单独运行命令行向导后需要重启主服务。若 GitHub 已创建应用但本机写入失败，直接手动配置已有应用，避免重复创建。
4. 在 GitHub 安装页面选择 **Only select repositories**，仅勾选需要统计的仓库。返回年报进入完整版，确认 GitHub 授权后，在列表中勾选本次统计范围，点击「生成完整版年报」。也可以先授权登录，再安装并点击「刷新列表」。
5. [管理安装范围](https://github.com/settings/installations)可以随时减少仓库。退出年报会清除本地会话。要取消长期授权，请在 GitHub [撤销 GitHub App 授权](https://github.com/settings/apps/authorizations)或[撤销 OAuth 授权](https://github.com/settings/applications)。

### 手动接入和多用户使用

- 按 [GitHub App 注册指南](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)创建专用应用。可以使用[预填本机参数的注册页](https://github.com/settings/apps/new?url=http%3A%2F%2F127.0.0.1%3A4178%2F&callback_urls%5B%5D=http%3A%2F%2F127.0.0.1%3A4178%2Fauth%2Fcallback&public=false&webhook_active=false&request_oauth_on_install=false&contents=read)。主页为 `http://127.0.0.1:4178/`，Callback URL 为 `http://127.0.0.1:4178/auth/callback`。关闭 Webhook 和安装时自动 OAuth。只开 Repository permissions 下的 **Contents 只读**，保留自动授予的 **Metadata 只读**，不申请其他权限。
- 在项目根目录按 [.env.example](.env.example) 填写 `GITHUB_APP_SLUG`（应用公开地址中 apps/ 后的标识）、`GITHUB_APP_CLIENT_ID` 和 `GITHUB_APP_CLIENT_SECRET`。修改已有配置后重启服务。无需填写个人令牌或私钥。切勿将密钥提交到仓库、放进 public 或发到聊天里。
- 一个 GitHub App 可支持两种版本。保留旧的 `GITHUB_CLIENT_ID` 和 `GITHUB_CLIENT_SECRET` 时，公开版新登录会优先使用独立的 [OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps)。旧 OAuth 会话无法访问任何完整版接口。
- 给其他用户或组织使用时，需将 GitHub App 的安装范围设为 **Any account**，并将主页和回调域名改为实际 HTTPS 域名。组织可能需要管理员批准。在保留 Host 的反向代理后设置 `BASE_URL`，用 `npm start` 启动，公网模式不提供注册向导或匿名查询。服务默认只监听 127.0.0.1。会话使用单进程内存，运行多个副本需额外处理会话路由。

## 隐私与分享

- 采用 [GitHub App 用户授权码与 PKCE](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app)。服务端使用用户令牌核对[应用安装和可访问仓库](https://docs.github.com/en/rest/apps/installations)，只处理账号和应用都有权限的仓库。安装暂停、标识不符、权限超出两项只读范围时跳过。最多获取 5 页安装和 50 页仓库，每页 100 条。
- 每次选择私有仓库时默认全部未选，最多选 100 个。生成时会重新核验所选 ID，范围变化会要求重选。已安装的 GitHub App 在 GitHub 端可能具有私有仓库访问权。历史查询若返回私有或内部仓库贡献，服务会在汇总前排除。
- Contents 只读权限具备读取源码的能力。年报查询 GitHub 提供的元数据和统计字段，不请求源码文件、代码差异或评论正文。应用不将仓库数据和报告写入数据库。常驻 Node 服务仅在内存中保留用户令牌，Vercel 版将会话加密后存入 HttpOnly Cookie，有效期最长 30 分钟。退出会清除浏览器 Cookie。已复制的 Cookie 在其他实例上可能持续有效至到期，立即停用可在 GitHub 撤销授权。
- **粉丝快照** 需要主动点击保存。当前浏览器按账号在本地保留时间和数量，可随时清除。只有两次记录之间能看到净变化，不推算过去一年的涨粉数。
- **个性化建议** 由浏览器中的 [K 近邻分类器](public/insights.mjs)将作息、项目集中度等特征与人工编排的样本比较。支持 [LanguageModel](https://developer.chrome.com/docs/ai/prompt-api) 的浏览器还可按需用端侧模型撰写来信。输入仅含汇总数字，不含用户名和仓库名。模型可能需要下载，未接入付费云端 AI。
- **报告阅读页会显示真实私有项目名。** 分享请用末页海报，避免直接截取阅读页。海报自动将私有项目名替换为「神秘项目」，保留用户名、日期、时刻、汇总数字及可能出现的公开项目名。隐私标记缺失或冲突时同样隐藏项目名。
- 公网海报的二维码由浏览器生成，只指向 HTTPS 站点根地址。登录版取 `BASE_URL`，浏览器直查版可使用当前站点的公开根域名。二维码中没有个人报告、账号、仓库或授权参数。本机与离线海报不显示二维码。

## 统计口径

- **年度提交** 按作者统计[公开仓库默认分支的可检索提交](https://docs.github.com/en/search-github/searching-on-github/searching-commits)。完整版再按用户登录名读取所选私有仓库的[默认分支提交](https://docs.github.com/en/rest/commits/commits#list-commits)。含合并提交，不含单独的议题与评审。同一 SHA 只计一次，优先标为私有，其次优先本人仓库、非 fork 仓库。项目数是有提交的仓库数。语言按仓库当前主语言汇总提交次数。
- 时间按年报时区和提交作者时间换算，当前年截止到查询时。活跃日、连续记录和最忙日按自然日计算。比较最晚提交以凌晨 4 点为界，凌晨 3 点排在晚上 11 点之后，日期显示实际当天。提交时间不能代表工作时长。私有仓库接口的时间过滤与作者时间不同，查询会前后各扩 31 天再裁剪，超出该窗口的跨年变基或摘取可能漏计。
- [GitHub 每个搜索查询最多返回 1,000 条](https://docs.github.com/en/rest/search/search)。应用会切分日期区间再分页。授权模式最多 24 次公开搜索，匿名模式最多 9 次，私有仓库共享 150 页预算，每页 100 条。公开仓库主语言最多批量查询 300 个仓库，缺失时补查 16 个，匿名模式最多查 12 个。分页截断、超时、限流、权限不足或语言缺失时会明确标注部分结果，无有效数据且请求失败时提示重试。
- GitHub 若将全年搜索的空结果标为不完整，应用会在原请求上限内将日期分成两段重试。仍然无法核实的空结果会提示稍后再试。

### 登录后的公开统计

| 指标 | 来源与范围 |
| --- | --- |
| [生涯与同期](server/history.mjs) | 从注册到所选年份，按 [GitHub 贡献记录](https://docs.github.com/en/graphql/reference/users#contributionscollection)分仓库核对公开状态，按贡献日统计，可能与年度提交搜索不同。当前年对比上年同月同日，闰日对照 2 月末。项目按仓库 ID 去重，外部项目指向本人以外的账号或组织提交过代码的仓库。创建项目按 GitHub 记录的本人创建且持有的仓库计算。 |
| PR、Issue 与评审 | 历史按发起或提交评审的日期计数，合并项按本人 PR 的[实际合并日期](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests)统计。协作页则追踪当年发起的 PR 中已有多少合并。 |
| [项目影响力](server/impact.mjs) | 本人公开非 Fork 仓库最多 300 个。[发行版](https://docs.github.com/en/graphql/reference/releases)按非草稿 Release 的发布时间统计。星数、Fork 和关注人数为当前值，年度获星和[收藏](https://docs.github.com/en/rest/activity/starring)仅含查询时仍保留的记录，公开收藏最多查最近 500 条。 |
| 外部项目与协作 | 外部参与含提交、提议题、发 PR 和评审，开源子集限 GitHub 识别出常见开源许可的项目。协作统计本人公开议题和 PR 的评论、评审、合并，本人给他人的评审及个人原创仓库收到的 PR。排除自己和机器人。与上一年相比未出现过的人，可能在更早年份合作过。 |
| 增删行数 | 从公开搜索定位仓库，读取[默认分支历史](https://docs.github.com/en/graphql/reference/commits)中的新增、删除数字，按作者、年份筛选并按 SHA 去重。包含文档和生成文件。最多 8 次搜索、30 批历史查询。未索引、跨年变基超过 31 天或分页截断时可能遗漏。 |
| [GitHub 徽章](server/badges.mjs) | 点击后从本人的公开 Achievements 页面提取徽章名称和等级。没有稳定 API 保证清单完整。页面隐藏、结构变动或无法读取时标记不可用。 |

历史对比中，只有已核实的空记录才表示零。缺失的历史指标留空，出现「部分数据」时请按已读取范围理解排名与累计值。

## 维护与验证

- [浏览器入口](public/index.html)、[统计模块](server/report.mjs)、[会话与授权](server/auth.mjs)、[仓库范围核验](server/installations.mjs)、[本机注册向导](setup.mjs)、[分享海报](public/poster.mjs)、[视觉素材记录](docs/art.md)。
- `npm test` 运行 [Node 测试](test/)。修改前端后运行 `npm run demo`，由[构建脚本](build-demo.mjs)重新生成离线示例。
- `npm run package:source` 使用系统 `tar` 工具，按[发布清单](release.mjs)重新构建示例并生成 `dist/github-year-2.0.0.tgz`。打包不需要密钥。发布前还需核对提交历史、素材许可和截图。
- [持续集成](.github/workflows/ci.yml)在 Node.js 22 和 24 上运行测试、静态版与 Vercel 构建、源码打包和离线示例一致性检查。推送到 `main` 后，两组检查全部通过才会自动发布到 Vercel 生产站。PR 和手动触发的检查不会发布。可[查看运行记录](https://github.com/niuyi1017/github-year/actions/workflows/ci.yml)或参考[自托管配置](docs/deployment.md#自动发布到-vercel)。
- 测试通过模拟 GitHub 响应覆盖授权回调、私有仓库和权限变化。上线前请按[公网部署指南](docs/deployment.md)使用测试账号完成真实授权、安装、撤销和海报扫码验证。

## 参与与许可

欢迎[反馈问题或提出想法](https://github.com/niuyi1017/github-year/issues/new/choose)。请使用模拟数据复现，涉及安全与隐私请走[私下反馈渠道](SECURITY.md)。

原创代码采用 [MIT 许可证](LICENSE)。字体、二维码组件及品牌标志请参阅[第三方声明](THIRD_PARTY_NOTICES.md)。本项目独立维护，与 GitHub 官方无隶属关系。
