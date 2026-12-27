# 安全问题报告

**请私下报告可能泄露账号、授权信息或仓库数据的问题。** 即使已退出登录，也请勿公开粘贴 Cookie、完整回调网址或请求日志。

**English summary.** Use GitHub’s private vulnerability reporting option if it is enabled. Otherwise, check the maintainer’s GitHub profile for a private contact method. A public issue should only ask for a private channel. Use synthetic examples and omit credentials, real repository names, callback URLs and raw logs.

## 联系维护者

1. 请通过 GitHub [私下报告漏洞 / Report a vulnerability](https://github.com/niuyi1017/github-year/security/advisories/new) 提交。本项目已开启私下报告。若你运行的是其他分支或副本，请先核对受影响的项目。
2. 若没有这个入口，请查看[维护者的 GitHub 公开资料](https://github.com/niuyi1017)，使用其提供的私下联系方式。
3. 若仍找不到渠道，可以在公开 Issue 中只写「我想私下报告一个安全问题，请提供联系方式。」请等双方建立私下渠道后再提供技术细节。

自托管实例涉及的日志、密钥或访问配置由该实例的运营者管理。请先私下通知运营者。如果问题也存在于本项目的代码中，可以另向项目维护者报告。

## 报告中可以提供什么

- 受影响的版本或提交号、运行方式，以及浏览器或 Node.js 版本。
- 复现所需的最少步骤、预期行为、实际行为和可能影响的范围。例如「取消仓库授权后，报告仍显示先前选择的项目」。
- 使用模拟数据、虚构项目名和已脱敏的截图说明现象。请只在自己有权测试的账号和环境中复现。

**即使通过私下渠道，也不要发送真实密钥、访问令牌、Cookie、授权码、一次性注册链接、真实仓库名称或 ID。** 请勿上传原始 HAR、完整网络面板截图、环境文件、个人年报或日志包。这些材料可能同时包含其他账号的信息。

## 如果凭据或数据已经外泄

- **年报用户**可先退出年报，在 GitHub [撤销 GitHub App 授权](https://github.com/settings/apps/authorizations)或[撤销 OAuth 授权](https://github.com/settings/applications)，并[检查安装范围](https://github.com/settings/installations)。其他云端实例上已复制的会话 Cookie 可能在过期前仍可使用。
- **站点运营者**应先限制受影响入口，撤销或轮换相关凭据。若泄露涉及跨实例会话密钥，请更换 `SESSION_SECRET` 并重新部署，检查仍在提供服务的旧实例。检查反向代理、托管平台和构建产物时，避免将敏感内容再次复制到工单。
- **公开附件或历史记录**可能已有副本。移除可见内容后，仍需处理其中暴露的凭据，并检查哪些数据曾可被访问。

相关说明见[数据与隐私](docs/privacy.md)、[系统结构](docs/architecture.md)和[部署指南](docs/deployment.md)。
