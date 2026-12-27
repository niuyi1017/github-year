# 将代码年报部署到公网

**站点运营方只需注册一次 GitHub App。** 接入后，访问者在首页用 GitHub 登录即可生成公开报告。希望加入私有提交时，可以从首页或公开报告进入仓库选择。访问者无需注册自己的应用、填写密钥或提供个人访问令牌。

| 使用场景 | 谁管理应用 | 启动方式 |
| --- | --- | --- |
| Vercel | 未接入时浏览器直查公开提交，配置站点专用 App 后开放 GitHub 登录与私有仓库选择 | `npm run build:vercel` 后使用 Vercel CLI 发布 |
| GitHub Pages、Cloudflare Pages | 仅公开查询和演示，无需应用 | `npm run build:pages`，上传 `dist/pages/` |
| 项目运营方的公共站点 | 运营方持有专用 GitHub App，允许其他账号安装 | `npm start`，经 HTTPS 反向代理访问 |
| 独立自托管站点 | 部署者注册自己的 GitHub App，使用自己的域名、回调和密钥 | 按下文配置并运行 `npm start` |
| 本机个人版 | 仅本人使用的 GitHub App，可通过向导创建 | 按[本机说明](../README.md)运行 `npm run local` 或 `npm run setup` |
| 仅体验页面 | 无需账号或 GitHub App | 在浏览器打开[离线示例](../demo.html) |

下文使用示例域名，请替换为正式域名。授权服务部署在域名的根路径。使用 Node.js 22.9 或更新版本，所有 npm 命令都在项目根目录执行。

## 使用 Vercel 部署

运行 [Vercel CLI](https://vercel.com/docs/cli) 登录并绑定专用项目。首次部署不需要配置 GitHub 密钥。请在绑定时核对团队与项目，避免覆盖其他站点。

```sh
vercel login
vercel link
npm test
npm run build:vercel
vercel deploy --prebuilt --prod
```

[构建脚本](../build-site.mjs)按照 [Vercel Build Output API](https://vercel.com/docs/build-output-api/primitives) 分开输出静态内容和一个 Node.js 函数。只上传 `.vercel/output/` 下的预构建内容。注意保护本地 `.env.local` 和 `.vercel/` 下的 CLI 配置。更改环境变量后需要重新部署，已运行的实例不会自动更新。

1. 打开生产域名的 `/api/session`。在没有 GitHub 凭据时，`browserLookup` 为真。公开提交查询直接从浏览器发送到 GitHub，受访客网络与 GitHub 匿名配额限制。站点不代理匿名请求。
2. 选择以下两种接入方式之一。若已有公共应用，使用手动方式，避免重复创建。
   - **自动注册** 适用于新项目、个人 GitHub 账号与生产 `*.vercel.app` 域名。用 `npm run setup:vercel -- https://your-project.vercel.app github-login vercel-team-slug` 启动[本机向导](../setup-vercel.mjs)。如果系统无法直接执行 `vercel`，用 `VERCEL_CLI` 变量指定 Vercel 原生可执行文件路径。用同一浏览器在 10 分钟内打开一次性链接、核对账号、在 GitHub 确认创建。向导核验项目绑定和生产域名，将配置写入这个项目的 Production 环境，密钥通过标准输入传给 CLI。向导不覆盖已有配置。若中断，查看 GitHub 和 Vercel 两处的设置，使用已创建应用补齐剩余配置。
   - **手动配置** 按下文第 1 节注册应用，在 Vercel → Project → Settings → Environment Variables 的 Production 环境中配置 `BASE_URL`、`GITHUB_APP_SLUG`、`GITHUB_APP_CLIENT_ID`、`GITHUB_APP_CLIENT_SECRET` 及独立的 `SESSION_SECRET`。最后两项使用 Secret 类型。会话密钥请使用密码管理器或安全随机数生成器生成，建议至少 32 个随机字节编码为 base64url。此部署方式只使用 GitHub App。
3. 再次运行 `npm run build:vercel` 和 `vercel deploy --prebuilt --prod`。在绑定的生产域名执行下文第 4 节验收，确认 `configured`、`fullAvailable`、`sealedSession` 为真。若更换域名，同时调整 GitHub 回调和 `BASE_URL`。

Vercel 可能使用不同实例处理授权和回调。[会话模块](../server/auth.mjs)将 PKCE 信息与用户会话分别加密后存入短期 `Secure`、`HttpOnly`、`SameSite=Lax` Cookie。登录过程最长 10 分钟，授权会话最长 30 分钟。退出会清除该浏览器的 Cookie。不同实例不共享吊销记录，已复制的 Cookie 可能在其他实例上继续有效至过期。必要时在 GitHub 撤销授权。轮换 `SESSION_SECRET` 并重新部署会使旧 Cookie 在新部署上失效。请勿将生产凭据注入预览环境。

### 自动发布到 Vercel

本仓库由 [GitHub Actions](../.github/workflows/ci.yml) 发布。推送或合并到 `main` 后，Node.js 22 和 24 两组测试与构建都通过，才会执行 `Deploy production`。任务串行执行，发布前会核对 `main` 最新提交，避免旧任务重跑时回退站点。PR、手动检查和没有配置项目变量的副本不会发布。

自托管时，先按上节确认目标项目能正常上线。采用本流程时不要同时给同一项目配置 Vercel 原生 Git 自动发布，否则一次推送可能触发两次构建。

1. 在仓库的 **Settings → Secrets and variables → Actions → Variables** 添加 `VERCEL_ORG_ID` 和 `VERCEL_PROJECT_ID`。两个标识取自已绑定项目的 `.vercel/project.json` 中的 `orgId` 与 `projectId`。请勿提交整个目录。
2. 在 Vercel 团队中创建仅对目标项目生效的 [OIDC 策略](https://vercel.com/docs/cli/oidc)。以下命令使用已登录的 GitHub CLI 和 Vercel CLI，在仓库根目录运行。将 `TEAM_SLUG` 和 `PROJECT_ID` 替换为自己的团队标识与项目 ID。

```sh
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
repo_id=$(gh api "repos/$repo" --jq .id)
vercel oidc-policies create --name github-year-main --scope TEAM_SLUG \
  --project PROJECT_ID --command deploy \
  --issuer https://token.actions.githubusercontent.com \
  --claim "aud=https://github.com/${repo%/*}" --claim "repository=$repo" \
  --claim "repository_id=$repo_id" --claim ref=refs/heads/main \
  --claim event_name=push \
  --claim "workflow_ref=$repo/.github/workflows/ci.yml@refs/heads/main"
```

3. 推送改动后，在仓库 Actions 中查看 `CI → Deploy production`。任务使用短期令牌执行 `vercel deploy --prebuilt --prod`。GitHub App 凭据和会话密钥只保留在 Vercel Production 环境，无需把它们或长期 Vercel 令牌发给 Actions。
4. 在 Vercel 核对部署状态、生产域名和 `sourceCommit`，再按下文验收。若更换分支、仓库或工作流路径，需同步调整策略。要暂停后续发布，可移除一个部署变量。若需撤销授权，在 Vercel 停用对应 OIDC 策略。

## 使用纯静态托管

运行 `npm run build:pages`，只发布 `dist/pages/` 目录内的文件。可以挂在仓库子路径下。浏览器直连 GitHub REST API，查询真实公开数据，不需要也不接受访问令牌。该版本没有授权回调，不提供账号扩展查询或私有仓库访问。子路径站点隐藏海报二维码，以免指向域名下的其他站点。

## v2.0.0 的账号扩展接口

Vercel 与常驻 Node 服务共用[账号扩展模块](../server/extras.mjs)。四个接口均要求有效的 GitHub 登录会话及同源 `POST`，使用当前会话的身份。代理需保留 `Origin`、Cookie、年份与时区参数。以下统计始终只计公开记录。读者勾选的私有仓库只进入年度主统计，不作为扩展接口的输入。

| 接口 | 触发方式 | 统计范围和限制 |
| --- | --- | --- |
| `/api/history` | 年报打开后后台加载 | [历史模块](../server/history.mjs)从注册年到报告年，以浏览器时区划分查询，逐仓库核对公开状态。最多 2 路并发、44 次 GraphQL 请求、40 秒。超出单页范围时会分段补查，无法核实的指标保留空值。 |
| `/api/impact` | 年报打开后后台加载 | [影响力模块](../server/impact.mjs)读取公开非 Fork 项目、获星、发布、收藏与公开协作。收藏接口不携带用户令牌。星数与粉丝是当前值，年度获星只含仍保留的星。协作记录受分页限制，不能据此还原所有合作关系。 |
| `/api/lines` | 用户点击查询 | 公开提交搜索定位仓库，再通过 GraphQL 查询默认分支的新增与删除数字，同一 SHA 去重。最多 8 次搜索、30 批历史查询。与影响力查询各有 50 秒内部上限。 |
| `/api/badges` | 用户点击读取 | [徽章模块](../server/badges.mjs)先核对登录账号，再无令牌请求本人的公开 Achievements 页面。限 18 秒、1.5 MB HTML，最多返回 100 个可识别徽章的名称和等级。隐藏、页面结构变化或请求失败时显示不可用。 |

更多[统计口径](../README.md)见项目说明。无需为扩展接口增加 GitHub 写权限、数据库或云端 AI 密钥。个性化建议由浏览器使用人工样本和 K 近邻算法生成。可选来信需要浏览器支持端侧 `LanguageModel`，可能需要下载模型。粉丝快照仅在读者选择保存后写入当前浏览器，本地保留最近 400 条，提供清除入口。

## 常驻 Node 服务和手动配置

## 1. 注册站点专用的 GitHub App

用运营方账号或组织进入 GitHub 的 **Settings → Developer settings → GitHub Apps → New GitHub App**。按照 [GitHub 注册指南](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)填写以下设置。

| GitHub 设置 | 公网站点的值 |
| --- | --- |
| Homepage URL | `https://example.com/` |
| Callback URL | `https://example.com/auth/callback`，不加语言、年份或其他参数 |
| Where can this GitHub App be installed? | **Any account**，让其他个人或组织可以自行安装 |
| Repository permissions | **Contents → Read-only**。保留 GitHub 自动授予的 **Metadata → Read-only** |
| 其余权限 | 保持 No access，包括组织权限和账号权限 |
| Webhook / Active | 关闭，事件留空 |
| Request user authorization (OAuth) during installation | 关闭。用户从年报网页发起授权 |
| Setup URL、Redirect on update、Device Flow | 留空或关闭 |
| Expire user authorization tokens | 保持开启 |

创建后生成一个 Client secret。记录该应用的 Client ID 和 `https://github.com/apps/<slug>` 中的标识。数字 App ID 无法代替 Client ID。项目使用[用户授权码与 PKCE](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app)，无需创建 PEM 私钥。

**Any account 只决定谁可以安装应用。** 用户在 GitHub 安装时选择仓库范围，组织策略可能要求管理员审批。详见 [GitHub 安装说明](https://docs.github.com/en/apps/using-github-apps/installing-a-github-app-from-a-third-party)。

## 2. 设置环境变量并检查发布配置

参考[环境变量模板](../.env.example)。生产环境优先通过服务管理器或密钥服务注入。若使用项目根目录下的 `.env`，请限制到运行服务的账号可读，避免把项目根目录作为静态网站目录。

| 变量 | 设置方式 |
| --- | --- |
| `BASE_URL` | `https://example.com`，必须与浏览器的 HTTPS 源一致。服务端据此生成回调地址和分享二维码，无需另设二维码网址 |
| `PORT` | 默认 `4178`，仅绑定 `127.0.0.1` |
| `GITHUB_APP_SLUG` | 上一步取得的应用标识 |
| `GITHUB_APP_CLIENT_ID`、`GITHUB_APP_CLIENT_SECRET` | 站点专用 GitHub App 的客户端凭据 |
| `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET` | 兼容既有 OAuth App，通常均留空 |

若同时配置两种应用，公开登录优先使用 OAuth App，加入私有仓库需要另行授权 GitHub App。旧 OAuth App 的回调也设为 `https://example.com/auth/callback`。应用拒绝带额外 scope 的令牌，旧授权若带其他权限，请在 GitHub 撤销后重新登录。仅配 OAuth App 只能生成公开报告，无法通过面向完整站点的发布检查。参见 [OAuth 授权行为](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)和[权限范围](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps)。

```sh
npm test
npm run check:release
npm start
```

常驻 Node 服务在生产环境变量注入后执行 `npm run check:release`，通过后再启动。检查读取进程环境或 `.env`，验证 HTTPS 公网根地址、二维码生成和三项 GitHub App 配置，并检查前端目录是否混入实际密钥或环境文件。它不调用 GitHub，无法确认密钥有效性、安装范围或回调设置。常驻 Node 服务的公网模式关闭本机注册向导和匿名用户名查询，且不使用 4179 端口。

用一个常驻 Node 进程运行服务。登录状态、PKCE 校验信息和用户令牌保存在进程内存中，重启会结束会话。不要在同一上游启用多进程轮询，否则授权回调可能落到另一个进程。服务器需要能通过 HTTPS 访问 `github.com` 和 `api.github.com`。

## 3. 配置 HTTPS 反向代理

以下为同机 Linux Nginx 示例。将 `server` 段放在 `http` 配置中，替换域名和证书路径。公开入口使用标准 443 端口，Node 端口仅供本机反向代理访问。

```nginx
server {
    listen 443 ssl;
    server_name example.com;
    ssl_certificate     /etc/nginx/tls/example.com/fullchain.pem;
    ssl_certificate_key /etc/nginx/tls/example.com/privkey.pem;

    access_log off;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header Connection "";
    proxy_connect_timeout 5s;
    proxy_send_timeout 120s;
    proxy_read_timeout 120s;
    proxy_request_buffering off;
    proxy_buffering off;
    proxy_cache off;

    location ~ ^/(auth|api)/ {
        error_log /dev/null crit;
        gzip off;
        proxy_pass http://127.0.0.1:4178;
    }
    location / {
        proxy_pass http://127.0.0.1:4178;
    }
}
```

- 服务校验 `Host` 和同源请求。保留外部域名、Cookie、Origin 和 Set-Cookie，勿重写回调路径。若外部使用非标准端口，`BASE_URL` 和上游收到的 Host 都应带上该端口，可用 `$http_host`。参见 [Nginx 代理请求头](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_set_header)。
- 公开报告请求上限 60 秒，包含私有仓库的请求上限 85 秒。检查 CDN、负载均衡和网关的超时设置，示例给代理预留 120 秒。关闭[响应缓冲](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_buffering)、[请求缓冲](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_request_buffering)和缓存，避免报告结果与仓库选择进入代理缓存或临时文件。
- 示例关闭该站点的[访问日志](https://nginx.org/en/docs/http/ngx_http_log_module.html#access_log)，并放弃授权和 API 路径的原始[错误日志](https://nginx.org/en/docs/ngx_core_module.html#error_log)。若需监控，记录路径类别、状态码和耗时的汇总值。逐层检查 CDN、网关、追踪和故障采集。不要采集完整请求行、查询参数、Referer、Cookie、Authorization、响应头或请求与响应正文。尤其要排除回调的 `code`、`state` 和令牌交换。
- 部署前用 `nginx -t` 验证实际配置。检查外层代理对 `/auth/` 和 `/api/` 的缓存策略，避免任何跨用户复用。年报生成进度使用 `application/x-ndjson` 分段返回。若所有进度到最后才一起出现，应检查每一层代理的缓冲与压缩设置。

## 4. 用测试账号验证登录、仓库权限和分享

1. 在未登录的隐私窗口访问 `https://example.com/api/session`。应看到 `configured`、`fullAvailable` 为真，`authenticated`、`publicLookup` 为假，`localSetup` 未启用。确认 `installUrl` 指向运营方创建的应用，`shareUrl` 为实际站点主页。
2. 用尚未安装应用的账号从首页生成公开报告。GitHub 登录授权后应直接返回年报，不要求安装。GitHub App 可在授权后[读取公开资源](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app)。
3. 从公开报告或首页选择加入私有仓库。在 GitHub 选择 **Only select repositories**，仅安装到准备好的测试仓库。回到年报刷新，确认候选仓库默认未选。勾选本次要统计的 1 至 100 个仓库，再生成报告。
4. 在选择和生成之间撤销一个仓库的安装权限，确认服务拒绝过期选择。服务会重新获取[当前账号与安装共有的仓库](https://docs.github.com/en/rest/apps/installations)，只接受应用标识相符、未暂停且只有两项只读权限的安装。安装超过 5 页或仓库合计超过 50 页时会提示截断，每页最多 100 项。
5. 核对公开版与完整版的历史和影响力均排除私有仓库。确认行数和官方徽章仅在点击后请求，模拟其中一个接口失败时主报告仍能翻阅。验证未登录及跨站请求被拒绝，检查网关没有缓存或记录请求内容。
6. 用中英文页面核对 16 个主题、50 枚站内勋章和 12 种年度形象。分别导出年度、生涯和成就海报，确认私有仓库名被隐藏，二维码仅回到站点入口。阅读页会显示真实私有仓库名，海报仍可能展示账号、日期、时间、统计值和公开项目名，分享前请预览。
7. 确认首次保存粉丝数时没有虚构增长数据，清除后本机不再保留快照。在不支持端侧模型的浏览器中也应能查看本地建议。
8. 退出后刷新确认会话结束。用户令牌最长保留 30 分钟。若要停止 GitHub 的长期授权，可分别[调整安装范围](https://github.com/settings/installations)、[撤销 GitHub App 授权](https://github.com/settings/apps/authorizations)或[撤销 OAuth App 授权](https://github.com/settings/applications)。

GitHub 的 [Contents 只读权限](https://docs.github.com/en/rest/commits/commits#list-commits)允许读取选定仓库的源码。站点不请求源码文件、代码差异或评论正文。若账号此前安装过同一个 GitHub App，GitHub 层面的用户令牌仍可能具备可访问私有仓库的权限。安装时的仓库范围与站内本次勾选的范围应分别向使用者说明。

## 5. 准备公开源码

在不含生产配置的干净工作目录中完成发布准备。运行 `npm test` 和 `npm run package:source`。脚本会重建离线示例，使用系统 `tar` 命令按[发布清单](../release.mjs)生成并核对 `dist/github-year-2.0.0.tgz`。打包不会发布网站、创建 GitHub 应用或上传仓库。

发布前用 `tar -tzf dist/github-year-2.0.0.tgz` 核对文件列表，复查包含的示例、截图和拟公开的提交历史。只公开源码、模拟数据、必要素材和空值模板。请将 `.env`、私钥、证书、令牌、日志、用户报告及真实私有仓库名称排除在源码、构建产物和公开附件之外。若凭据曾泄露，立即[轮换相关凭据](https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/best-practices-for-creating-a-github-app)。

保留项目的 [MIT 许可证](../LICENSE)、[素材与字体说明](art.md)、[二维码组件的 MIT 声明](../public/qr.mjs)和[其他第三方许可](../THIRD_PARTY_NOTICES.md)。提交前请阅读[贡献指南](../CONTRIBUTING.md)。合并到 `main` 会触发[自动发布](#自动发布到-vercel)。
