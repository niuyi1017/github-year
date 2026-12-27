# 贡献指南 · Contributing

欢迎用中文或英文反馈问题、提建议和提交补丁。参与讨论时请遵守[行为准则](CODE_OF_CONDUCT.md)。

**安全漏洞或疑似数据泄露请按[安全说明](SECURITY.md)处理。** 请勿在公开 Issue、PR、提交历史、测试样本或截图中放入真实私有信息，包括仓库名与 ID、提交内容、个人年报、授权回调地址、Cookie、令牌和密钥。复现问题请使用模拟数据。

## 本地验证

需要 Node.js 22.9 或更高版本。在项目根目录运行 `npm run local`，打开[中文示例](http://127.0.0.1:4178/?demo=full&lang=zh)或[英文示例](http://127.0.0.1:4178/?demo=full&lang=en)。示例和测试都无需真实 GitHub 凭据。

1. 每个 PR 聚焦一个问题。说明复现步骤、预期结果和改动影响。涉及统计口径时，给出一组模拟输入和预期值。
2. 为行为变化补充[测试](test/)，模拟 GitHub 响应，运行 `npm test`。涉及权限时，验证未选中的仓库不会进入报告，账号扩展统计只使用公开数据。
3. 界面改动请同步中英文文案，在手机与桌面布局下验证，运行 `npm run demo` 重新生成离线示例。用法变化请同步更新[中文说明](README.md)和[英文说明](README.en.md)。
4. 新增、删除或更名需要发布的文件时，同步更新 [release.mjs](release.mjs) 的 `files` 白名单。运行 `npm run package:source` 验证打包，需要系统 `tar`。不要提交 `dist/` 或本地配置。

## English

Issues and PRs are welcome in Chinese or English. Follow the [code of conduct](CODE_OF_CONDUCT.md). Use synthetic examples only. Never post private data, credentials, callback URLs or real reports. Follow [SECURITY.md](SECURITY.md) for vulnerabilities or suspected leaks.

Use Node.js 22.9+ and `npm run local` for the demos above. Mock GitHub responses, add regression tests and run `npm test`. For UI changes, check both languages on mobile and desktop and run `npm run demo`. Update both READMEs when usage changes. Keep the `files` allowlist in [release.mjs](release.mjs) in sync with release files and verify with `npm run package:source` (requires `tar`).
