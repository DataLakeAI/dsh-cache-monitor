# Cache Expiry Reminder for DSH

[中文](README.md) · [Details](docs/DETAIL.en.md)

A conversation plugin for DeepSeek Harness (DSH). After a long pause, the model's prompt cache has probably expired, so your next message **re-reads the whole context at full price**. This plugin tells you so above the composer and offers a cheaper way forward.

## What you see

![The reminder bar](docs/assets/reminder-bar.png)

**Normally**: one quiet line above the composer.

> Idle for 12 min · Last request: 342,000 input tokens · Session cache hit rate 97%

**After a long idle**: a warning bar.

> **Cache may have expired** · Idle for 47 min
> The next message will re-read about 342K tokens of context at full price. To continue this task, compact first with a lower-cost summarization model, then continue with your original model.
>
> **[Compact]** [New conversation] [Dismiss this reminder]

| Button | What it does |
| --- | --- |
| Compact | Runs DSH's built-in `/compact`. It may call a model to summarize, which costs money. |
| New conversation | Starts a new conversation in the same workspace; the original stays in the sidebar. |
| Dismiss this reminder | Hides the bar for this idle period only. |

## Install

Requires DSH **0.2.2-rc.5**. Published on npm as [dsh-cache-monitor](https://www.npmjs.com/package/dsh-cache-monitor).

### Desktop app

Desktop plugins are managed by the app only (`dsh plugin --profile desktop` is refused):

1. Open the **Plugins** panel and click **Add plugin**.
2. Search for `dsh-cache-monitor`, or pick a folder cloned from this repo.
3. It should show **Running**; restart DSH if it does not.

### Web UI / other profiles (command line)

```sh
dsh plugin --profile web add dsh-cache-monitor
```

Restart DSH afterwards.

### From source

```sh
git clone https://github.com/DataLakeAI/dsh-cache-monitor.git ~/dsh-plugins/dsh-cache-monitor
```

Desktop: pick that folder under **Add plugin**. Web: `dsh plugin --profile web add ~/dsh-plugins/dsh-cache-monitor`. After `git pull`, toggle the plugin off and on.

### Update

- Desktop: update from the Plugins panel, or remove and add again.
- Web: `dsh plugin --profile web add dsh-cache-monitor@latest`, then restart DSH.

### Uninstall

- Desktop: **Uninstall** on the plugin detail page.
- Web: `dsh plugin --profile web remove dsh-cache-monitor`, then restart DSH.

## When it shows up

Both must hold (defaults): the conversation has been idle for **45 minutes**, and the **whole current context** is at least **30,000 tokens** (read from the latest request's input, since every request resends the full conversation). It stays hidden while the model is replying, and after a compaction it waits for the next model reply.

## Configure

In your DSH profile's `cordis.patch.yml`, add `config` to the plugin entry (positive integers):

```yaml
- id: cache-expiry-reminder
  name: dsh-cache-monitor
  config:
    idleMinutes: 45
    minPromptTokens: 30000
    showStatus: false   # true = also show a quiet status line when idle time is short
```

On macOS desktop the file is usually `~/.dsh/profiles/desktop/cordis.patch.yml`. Restart DSH after editing. To test quickly, temporarily set both values to `1`.

## How the numbers work

- **Input tokens** = uncached input + cache reads + cache writes of the latest request. Every request resends the whole conversation, so this is roughly the size of the current context. The next message will be a little larger (the last reply plus your new text), hence "about".
- **Session cache hit rate** = cache reads ÷ total input, accumulated over the whole conversation (the same basis as the figure DSH shows below the composer; it is not reset by compaction). It is shown only in the optional status line (`showStatus: true`), not in the warning bar, where a past hit rate would contradict "cache may have expired". Hidden when the provider reports no cache data.
- **Idle time** counts from the end of the latest turn (or the last model reply). For saved conversations it is computed from the stored history.

## FAQ

**Why no reminder?** All of these must hold: idle for at least `idleMinutes` (default 45), current context at least `minPromptTokens` (default 30,000), the conversation is not running, and you have not dismissed this idle period.

**Want idle time and hit rate always visible?** Set `showStatus: true` for a quiet status line.

## Limitations

- Whether the cache has really expired is **unknown**; the plugin only infers it from idle time. Providers differ, so tune `idleMinutes`.
- Shown in the DSH conversation UI only, not the CLI.
- Tested only on DSH 0.2.2-rc.5.
- No cost estimate, only token counts.

## Roadmap

Planned directions, not commitments. Suggestions are welcome in [Issues](https://github.com/DataLakeAI/dsh-cache-monitor/issues).

**Usability**
- [ ] Edit thresholds from the Plugins panel (today you edit `cordis.patch.yml`)
- [ ] Pick a default idle time per model provider (cache lifetimes differ)
- [ ] Early warning (optional, off by default): remind before the cache is likely to expire, when compacting still mostly reads cached input and is cheaper. Needs verified cache lifetimes per model first
- [ ] Cost estimate: turn "re-read about 342K tokens" into an approximate price

**Installation**
- [x] Publish to npm ([dsh-cache-monitor](https://www.npmjs.com/package/dsh-cache-monitor))
- [ ] List in the DSH plugin marketplace (submitted as [PR #20752](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/20752), awaiting review)

**Reliability**
- [x] Automated tests (token math, idle logic, cumulative hit rate, config validation): `npm test`
- [x] GitHub Actions workflow (Node 20 / 22); currently disabled because of an account billing issue, run `npm test` locally
- [ ] Verify on more DSH versions
- [x] `CHANGELOG`

**Other tools** (separate projects, not in this repo)
- [ ] Claude Code: idle reminder and context size via the status line or hooks
- [ ] Codex app: investigate its extension points first

## Acknowledgements

Shared with the [LINUX DO](https://linux.do) community — thanks for the feedback.

## License

[MIT](LICENSE)
