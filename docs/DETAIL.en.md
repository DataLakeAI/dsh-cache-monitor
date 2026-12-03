# Cache Expiry Reminder

Nothing is shown during normal use. With `showStatus: true`, a quiet line above the composer shows the idle time, the latest request's input tokens (the size of the whole current context) and the session-wide cache hit rate. The hit rate appears only in that line, not in the warning bar. Idle time determines when the reminder appears. Actual cache expiry remains unknown.

The reminder, which says how much context the next message would re-read at full price, and its action buttons appear once per idle period, after **45 idle minutes** with the whole current context at least **30,000 tokens** (read from the latest request's input). Both thresholds are configurable on the plugin entry in the current DSH profile. When you open a saved conversation, the monitor reads the previous reply and its recorded usage. The idle duration starts from the recorded turn end when available. After compaction, the monitor waits for the next model reply.

- **Compact conversation** runs the built-in `/compact` command. Compaction can call a model to summarize conversation history.
- **New conversation** uses DSH's native new-conversation action. You can return to the original conversation from the sidebar.

## Configure the thresholds

Add a configuration override for the installed entry in the current profile's `cordis.patch.yml`. Use positive integers for both fields.

```yaml
- id: cache-expiry-reminder
  name: dsh-cache-monitor
  config:
    idleMinutes: 45
    minPromptTokens: 30000
    showStatus: false   # true = always show a quiet status line
```
