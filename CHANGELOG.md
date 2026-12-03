# Changelog

## 0.1.2 — 2026-12-03

- 平时不再常驻显示小字，只在缓存可能过期时弹出提醒条；新增配置 `showStatus: true` 可恢复常驻小字。
  The quiet status line is now off by default (opt in with `showStatus: true`); only the expiry alert shows.
- 修复小字没有背景、被下方聊天内容透出叠字的问题。
  Fix message text showing through the status line (added an opaque background).

## 0.1.1 — 2026-12-02

- 平时那一行显示整个会话的累计缓存命中率（与 DSH 自带的命中率同一口径）；提醒条里不显示。
  Show the whole-session cache hit rate in the quiet idle line (not in the warning bar).
- README 增加效果截图、命令行安装 / 更新 / 卸载说明、路线图。
  README: screenshot, CLI install/update/uninstall, roadmap.
- 首次发布到 npm。First npm release.

## 0.1.0 — 2026-12-02

- 首个版本：空闲时间与上下文大小显示；空闲满 45 分钟且上下文达到 30,000 tokens 时提醒；「压缩 / 新开对话 / 关闭本轮提醒」按钮；阈值可配置；中英文界面。
  First release: idle time and context size, idle reminder with Compact / New conversation / Dismiss, configurable thresholds, zh/en UI.
