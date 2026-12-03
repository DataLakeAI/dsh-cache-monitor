# 缓存失效提醒 · DSH Cache Expiry Reminder

[English](README.en.md) · [详细说明](docs/DETAIL.md)

DeepSeek Harness (DSH) 的对话插件。
长时间没回复对话后，模型的提示缓存很可能已经失效，此时再发一条消息，**整段上下文都要按全价重新计费**。
这个插件在输入框上方提醒你这件事，并给出省钱的办法。

## 效果

![提醒条效果](docs/assets/reminder-bar.png)

**平时**：什么都不显示，不打扰。（想常驻一行状态小字，见下方「修改阈值」里的 `showStatus`。）

**空闲够久之后**：变成带警告边框的提醒条。

> **缓存可能已过期** · 已空闲 47 分钟
> 下一条消息会按全价重读约 342K tokens 的上下文。如果还要继续当前任务，建议先用费用较低的摘要模型压缩，再用原模型接着做。
>
> **[压缩]** [新开对话] [关闭本轮提醒]

| 按钮 | 作用 |
| --- | --- |
| 压缩 | 运行 DSH 内置的 `/compact`，把长上下文压成摘要。压缩可能调用模型生成摘要，会产生费用。 |
| 新开对话 | 在当前工作区新开一个对话，原对话仍在侧栏，可随时回去。 |
| 关闭本轮提醒 | 本次空闲期内不再提醒；下次对话再进入空闲会重新计算。 |

## 安装

要求：DSH **0.2.2-rc.5**。已发布到 npm：[dsh-cache-monitor](https://www.npmjs.com/package/dsh-cache-monitor)。

### 桌面版（DeepSeek Harness App）

桌面版的插件只能在 App 里管理（`dsh plugin --profile desktop` 会被拒绝）：

1. 打开 DSH，进入 **插件** 面板，点击 **添加插件**。
2. 搜索 `dsh-cache-monitor` 安装；或者选择从本仓库下载的文件夹。
3. 看到「缓存失效提醒」显示 **运行中** 即成功，没生效就重启 DSH。

### Web 版 / 其他 profile（命令行）

```sh
dsh plugin --profile web add dsh-cache-monitor
```

`dsh plugin` 会把参数交给 pnpm，在该 profile 目录里安装并挂上插件。装完重启 DSH。

### 从源码安装（想改代码时用）

```sh
git clone https://github.com/DataLakeAI/dsh-cache-monitor.git ~/dsh-plugins/dsh-cache-monitor
```

桌面版：在 **添加插件** 里选择这个文件夹。Web 版：`dsh plugin --profile web add ~/dsh-plugins/dsh-cache-monitor`。
以这种方式安装时，`git pull` 后在插件面板把它关掉再打开即可更新。

### 更新

- 桌面版：在插件面板里更新，或卸载后重新添加。
- Web 版：`dsh plugin --profile web add dsh-cache-monitor@latest`，然后重启 DSH。

### 卸载

- 桌面版：插件详情页右上角 **卸载**。
- Web 版：`dsh plugin --profile web remove dsh-cache-monitor`，然后重启 DSH。

## 触发条件

同时满足以下两条，才会显示提醒条（默认值）：

- 对话已**空闲满 45 分钟**；
- **当前整段上下文**达到 **30,000 tokens**（太短的对话不值得提醒）。这个大小取自最近一次模型请求的输入量，因为每次请求都会带上整段对话。

另外：模型正在回复时不显示；压缩完成后，等到下一次模型回复才重新计算。

## 修改阈值

在你当前 DSH 配置的 `cordis.patch.yml` 中，给插件条目加上 `config`（前两项是正整数，`showStatus` 是 true/false）：

```yaml
- id: cache-expiry-reminder
  name: dsh-cache-monitor
  config:
    idleMinutes: 45        # 空闲多少分钟后提醒
    minPromptTokens: 30000 # 上次输入至少多少 tokens 才提醒
    showStatus: false      # 设为 true：平时也显示一行小字（空闲时间 · 上次输入 · 缓存命中率）
```

macOS 桌面版的配置文件通常在 `~/.dsh/profiles/desktop/cordis.patch.yml`。修改后重启 DSH。
想快速试效果，可以临时把 `idleMinutes` 改成 `1`、`minPromptTokens` 改成 `1`，试完改回。

## 数字是怎么来的

- **上次输入 / 342K tokens**：当前整段上下文的大小，取自最近一次模型请求的总输入量，即「未命中缓存的输入 + 命中缓存的输入 + 新写入缓存的输入」。每次请求都会带上整段对话，所以它约等于当前整段上下文的大小。
- 下一条消息发出时，上下文还会多出模型上一轮的回复和你新发的内容，所以实际会略大，文案里写的是「约」。
- **整个会话缓存命中率**：整个会话累计的「命中缓存的输入 ÷ 全部输入」，和 DSH 下方显示的命中率是同一口径，压缩后也不会清零。只在 `showStatus: true` 的小字里显示；提醒条里不显示，因为它反映的是过去的缓存状态，会和「缓存可能已过期」矛盾。拿不到缓存数据时这一项不显示。
- **空闲时长**：从最近一轮结束（或最后一次模型回复）算起。打开历史对话时，会读取已保存的记录来计算。

## 常见问题

**为什么没有弹提醒？** 需要同时满足：空闲已满 `idleMinutes`（默认 45 分钟）、当前上下文已达 `minPromptTokens`（默认 30,000 tokens）、对话没有在运行、且这一轮空闲你还没点过「关闭本轮提醒」。

**想平时也看到空闲时间和命中率？** 在配置里加 `showStatus: true`，会常驻一行小字。

## 已知限制

- **实际缓存是否已失效是未知的。** 插件只能根据空闲时间推测，所以写的是「可能已过期」。不同模型提供方的缓存有效期不同，请按需调整 `idleMinutes`。
- 只在 DSH 的对话界面里显示，不影响命令行（CLI）。
- 仅在 DSH 0.2.2-rc.5 上测试过，其他版本未验证。
- 提醒里没有费用估算，只给出 tokens 数量。

## 路线图 / 待办

以下是计划中的方向，不代表承诺的时间。欢迎在 [Issues](https://github.com/DataLakeAI/dsh-cache-monitor/issues) 里提建议。

**更好用**
- [ ] 在插件面板里直接修改阈值（目前需要改 `cordis.patch.yml`）
- [ ] 按模型提供方自动选择默认空闲时间（各家缓存有效期不同）
- [ ] 提前提醒（可选，默认关闭）：缓存可能快过期时就提示，此时压缩读取的多半还是缓存，比过期后再压缩便宜。需要先弄清各模型缓存的实际保留时间
- [ ] 费用估算：按模型单价把「重读约 342K tokens」换算成大致金额

**更好装**
- [x] 发布到 npm（[dsh-cache-monitor](https://www.npmjs.com/package/dsh-cache-monitor)）
- [ ] 登记到 DSH 插件市场（已提交 [PR #20752](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/20752)，等待审核）

**更可靠**
- [x] 自动测试（token 计算、空闲判断、累计命中率、配置校验），运行 `npm test`
- [x] GitHub Actions 自动检查配置（Node 20 / 22）；目前因账单问题暂时停用，本地用 `npm test` 运行测试
- [ ] 在更多 DSH 版本上验证
- [x] `CHANGELOG` 更新记录

**其他工具**（会是单独的项目，不放在本仓库）
- [ ] Claude Code 版：用状态栏或 hook 实现空闲提醒和上下文大小显示
- [ ] Codex app：先调研它开放的扩展方式，再决定是否可行

## 文件结构

```
index.js        后端：记录每个会话的用量和空闲状态，提供给界面读取
client.js       前端：输入框上方的提醒条（React）
cordis.patch.yml  插件注册条目
locale/         界面文案（中文 / English）
docs/           详细说明
package.json    插件清单（入口、版本要求）
```

## 致谢

本项目在 [LINUX DO](https://linux.do) 社区分享，感谢社区的交流与反馈。

## 许可证

[MIT](LICENSE)
