# Lexis Web for Safari — Mac 临时加载版

适用于 macOS Safari 26 及以上版本。无需 Xcode、开发者年费或 App Store。
与 Chrome / Firefox 共用源码：自动高亮、悬浮词条、划词添加、别名搜索、网站词典开关和弹丸位置设置。

## 安装

1. Safari → 设置 → 高级 → 勾选「显示网页开发者功能」（Show features for web developers）。
2. 打开设置中的「开发者」（Developer），允许未签名扩展（Allow unsigned extensions）。
3. 点「添加临时扩展」（Add Temporary Extension），选择本 ZIP 或解压后的 `safari` 文件夹。选包含 `manifest.json` 的这一层。
4. 在「扩展」中启用 Lexis Web，允许它访问你需要高亮的网站。授权后刷新已经打开的网页。
5. 在 Obsidian 的 Lexis 设置中开启本地桥接，复制访问令牌。保持本机 Obsidian 运行。
6. 点 Safari 工具栏的 Lexis Web，填入令牌和 Obsidian 中的端口（默认 `12345`，主机 `127.0.0.1`），点「测试连接」和「同步词库」。如果询问本地地址访问权限，请允许。

## 最短验收

在普通网页找一个已有词条，检查自动高亮、悬浮解释；再划选一个新词，检查弹丸和添加后的高亮。在 Obsidian 中确认新词保存到了选定词典。

## 使用限制

- 这是临时加载 ZIP，不是签名的 `.app` 或 `.dmg`。Safari 退出或临时扩展满 24 小时后，需要重新加载；未签名扩展开关也可能需要重新开启。
- 缓存和配置保存在 Safari 自己的扩展存储中，不继承 Chrome / Firefox 的令牌或缓存。临时扩展被移除后，重新加载时可能需要再次填写令牌和同步；笔记仍保存在 Obsidian。
- 首版只用于同一台 Mac 上的 Safari 与 Obsidian。不能直接安装到 iPhone / iPad，也不支持跨设备连接。
- 网页权限由 Safari 管理。若面板连接成功但网页不高亮，先检查该网站的权限并刷新页面。Safari 内部页、其他扩展页面和本地 `file://` 页面不在本包支持范围内。
- 自动检查覆盖打包完整性与共享逻辑；真实 Safari 扩展加载、权限和点击交互仍需以上述步骤验收。

后续在 Safari → 设置 → 扩展中重新加载扩展即可更新代码；临时扩展已被移除时，重新添加此 ZIP。

Apple 安装规则：https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension
