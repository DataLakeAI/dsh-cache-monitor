window.__ModuleLoader__.load({
  id: 'dsh-cache-monitor',
  factory(require) {
    const { createElement: h, useEffect, useRef, useState } = require('react')
    const namespace = 'dsh-cache-monitor'
    const pollMs = 30_000
    const dictionaries = {
      zh: {
        usage: '上次输入 {tokens} tokens',
        usageHit: '上次输入 {tokens} tokens · 整个会话缓存命中率 {hit}',
        fullPrice: '下一条消息会按全价重读约 {tokens} tokens 的上下文。如果还要继续当前任务，建议先用费用较低的摘要模型压缩，再用原模型接着做。',
        idle: '已空闲 {minutes} 分钟',
        idleHours: '已空闲 {hours} 小时 {minutes} 分钟',
        idleDays: '已空闲 {days} 天 {hours} 小时',
        unknown: '未知',
        expiry: '缓存可能已过期',
        compact: '压缩',
        compacting: '正在压缩…',
        compactConfirmed: '压缩命令已完成',
        compactUnavailable: '当前会话无法执行压缩。',
        compactError: '压缩失败',
        newChat: '新开对话',
        dismiss: '关闭本轮提醒',
      },
      en: {
        usage: 'Last request: {tokens} input tokens',
        usageHit: 'Last request: {tokens} input tokens · Session cache hit rate {hit}',
        fullPrice: 'The next message will re-read about {tokens} tokens of context at full price. To continue this task, compact first with a lower-cost summarization model, then continue with your original model.',
        idle: 'Idle for {minutes} min',
        idleHours: 'Idle for {hours} hr {minutes} min',
        idleDays: 'Idle for {days} d {hours} hr',
        unknown: 'unknown',
        expiry: 'Cache may have expired',
        compact: 'Compact',
        compacting: 'Compacting…',
        compactConfirmed: 'Compaction command completed',
        compactUnavailable: 'Compaction is unavailable in this conversation.',
        compactError: 'Compaction failed',
        newChat: 'New conversation',
        dismiss: 'Dismiss this reminder',
      },
    }
    const wrapper = {
      width: 'calc(100% - 2 * var(--dsh-composer-side-clearance, 16px))',
      maxWidth: 'var(--dsh-composer-card-max-width, 820px)',
      marginInline: 'auto',
      boxSizing: 'border-box',
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '6px 12px',
      padding: '5px 10px',
      fontSize: 12,
      lineHeight: 1.5,
      color: 'var(--dsw-alias-label-secondary, currentColor)',
      // Opaque backdrop: the dock floats over the transcript, so without it
      // message text shows through the quiet line.
      background: 'var(--dsw-specific-menu, Canvas)',
      borderRadius: 'var(--dsw-radius-md, 8px)',
    }
    const warning = {
      border: '1px solid var(--dsw-alias-border-l1, currentColor)',
      borderInlineStart: '3px solid var(--dsw-alias-state-warning, #bc8600)',
      borderRadius: 'var(--dsw-radius-md, 8px)',
      background: 'var(--dsw-specific-menu, transparent)',
    }
    const primaryButton = {
      fontWeight: 600,
      borderColor: 'var(--dsw-alias-state-warning, #bc8600)',
      color: 'var(--dsw-alias-state-warning, #bc8600)',
    }
    const quietButton = { borderColor: 'transparent', opacity: 0.65 }
    const actions = { display: 'flex', flexWrap: 'wrap', gap: '4px 6px' }
    const button = {
      font: 'inherit',
      color: 'var(--dsw-alias-label-primary, currentColor)',
      background: 'transparent',
      border: '1px solid var(--dsw-alias-border-l1, currentColor)',
      borderRadius: 'var(--dsw-radius-md, 6px)',
      padding: '2px 7px',
    }

    function formatCacheHit(cacheReadTokens, promptTokens) {
      if (!Number.isFinite(cacheReadTokens) || !(promptTokens > 0)) return null
      const percent = 100 * cacheReadTokens / promptTokens
      if (percent > 0 && percent < 0.1) return '<0.1%'
      if (percent > 99.9 && percent < 100) return '>99.9%'
      return `${Math.round(percent * 10) / 10}%`
    }

    function formatTokens(n) {
      return n >= 1000 ? `${Math.round(n / 1000)}K` : String(n)
    }

    function useMonitor(read, onCompacted, running) {
      const [sample, setSample] = useState(null)
      useEffect(() => {
        if (running) {
          setSample(null)
          return
        }
        const lifetime = new AbortController()
        let pending = false
        let revision = 0
        const unsubscribe = onCompacted(() => {
          revision++
          setSample(null)
        })
        async function refresh() {
          if (pending) return
          pending = true
          const readRevision = revision
          try {
            const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(10_000)])
            const view = await read(signal)
            if (!lifetime.signal.aborted && readRevision === revision) {
              setSample({ view, now: Date.now() })
            }
          } catch {
            if (!lifetime.signal.aborted && readRevision === revision) setSample(null)
          } finally {
            pending = false
          }
        }
        void refresh()
        const timer = setInterval(refresh, pollMs)
        return () => {
          unsubscribe()
          clearInterval(timer)
          lifetime.abort()
        }
      }, [read, onCompacted, running])
      return running ? null : sample
    }

    function Reminder({
      sessionId, read, onCompacted, compact, startSession, dismiss, isDismissed, useSession, useWorkspaces, t,
    }) {
      const running = useSession(state => state.running)
      const workspaceId = useWorkspaces(state => state.items.find(
        workspace => workspace.sessionIds.includes(sessionId),
      )?.workspaceId)
      const sample = useMonitor(read, onCompacted, running)
      const [dismissed, setDismissed] = useState(null)
      const [outcome, setOutcome] = useState(null)
      const busy = useRef(false)
      const [compacting, setCompacting] = useState(false)
      const view = sample?.view
      const idleSince = view?.idleSince
      const minutes = Number.isFinite(idleSince)
        ? Math.max(0, Math.floor((sample.now - idleSince) / 60_000))
        : null
      const handled = minutes !== null && (dismissed === idleSince || isDismissed(idleSince))
      const alert = !handled && minutes !== null && minutes >= view.idleMinutes
        && Number.isFinite(view.promptTokens)
        && view.promptTokens >= view.minPromptTokens
      const compactOutcome = !running && (!view?.lastRequestAt
        || view.lastRequestAt === outcome?.lastRequestAt) ? outcome : null
      useEffect(() => {
        if (!outcome || outcome.error) return
        const timer = setTimeout(() => setOutcome(null), 5000)
        return () => clearTimeout(timer)
      }, [outcome])

      async function executeCompact() {
        if (busy.current || running) return
        busy.current = true
        setCompacting(true)
        setOutcome(null)
        const lastRequestAt = view?.lastRequestAt
        try {
          const result = await compact()
          if (!result.ok) throw new Error(result.error.message)
          const command = result.value?.result
          if (!command) {
            setOutcome({ lastRequestAt, text: t('compactUnavailable'), error: true })
          } else {
            if (command.kind === 'success') {
              dismiss(idleSince)
              setDismissed(idleSince)
            }
            setOutcome({
              lastRequestAt,
              text: command.text ?? t('compactConfirmed'),
              error: command.kind === 'error',
            })
          }
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error)
          setOutcome({ lastRequestAt, text: `${t('compactError')} · ${detail}`, error: true })
        } finally {
          busy.current = false
          setCompacting(false)
        }
      }

      if (compacting || (compactOutcome && !compactOutcome.error)) {
        return h('div', { role: 'status', style: wrapper },
          compacting ? t('compacting') : compactOutcome.text)
      }

      if (handled || (!Number.isFinite(view?.promptTokens) && !compactOutcome)) return null
      // Hit rate is the whole-session cumulative figure (same basis as DSH's own
      // number). It is shown only in the quiet line: in the alert it would
      // contradict "cache may have expired".
      // Outside the alert the status line is opt-in (config `showStatus`).
      if (!alert && !view?.showStatus && !compactOutcome) return null
      const hit = formatCacheHit(view?.totalCacheReadTokens, view?.totalPromptTokens)
      const usage = Number.isFinite(view?.promptTokens)
        ? t(hit ? 'usageHit' : 'usage', { tokens: new Intl.NumberFormat().format(view.promptTokens), hit })
        : null
      const idle = minutes === null ? null : minutes < 60
        ? t('idle', { minutes })
        : minutes < 1440
          ? t('idleHours', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
          : t('idleDays', { days: Math.floor(minutes / 1440), hours: Math.floor(minutes % 1440 / 60) })
      return h('div', { style: alert ? { ...wrapper, ...warning } : wrapper },
        h('div', { style: { flex: '1 1 250px' } },
          alert
            ? h('div', null, h('strong', { role: 'status' }, t('expiry')), ' · ', idle)
            : (view?.showStatus ? [idle, usage].filter(Boolean).join(' · ') : null),
          alert && Number.isFinite(view?.promptTokens)
            && h('div', null, t('fullPrice', { tokens: formatTokens(view.promptTokens) })),
          compactOutcome && h('div', { role: 'alert' }, compactOutcome.text)),
        alert && h('div', { style: actions },
          h('button', { type: 'button', style: { ...button, ...primaryButton }, onClick: executeCompact },
            t('compact')),
          h('button', {
            type: 'button', style: button, onClick: () => startSession(workspaceId),
          },
            t('newChat')),
          h('button', {
            type: 'button', style: { ...button, ...quietButton },
            onClick: () => { dismiss(idleSince); setDismissed(idleSince) },
          }, t('dismiss'))))
    }

    return {
      inject: ['slots', 'locale', 'connection', 'remote', 'remote.commands', 'uiWorkspace'],
      apply(ctx) {
        const dismissedBySession = new Map()
        ctx.effect(() => ctx.locale.register(namespace, dictionaries), 'cache reminder: locale')
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock',
          id: namespace,
          order: 15,
          locale: namespace,
          inject: sessionId => ({
            sessionId,
            async read(signal) {
              const result = await ctx.connection.rpc.call(
                '/api', 'cacheMonitor/view', { args: { sessionId } }, signal,
              )
              if (!result.ok) throw new Error(result.error.message)
              return result.value
            },
            compact: () => ctx.remote.commands.execute(sessionId, '/compact', []),
            onCompacted: listener => ctx.on('command/executed', (id, command, result) => {
              if (id === sessionId && command === 'compact'
                && result.kind === 'success' && result.sourceEventSeq !== undefined) listener()
            }),
            startSession: workspaceId => ctx.uiWorkspace.startSession(workspaceId),
            dismiss: idleSince => dismissedBySession.set(sessionId, idleSince),
            isDismissed: idleSince => dismissedBySession.get(sessionId) === idleSince,
          }),
        }, props => h(Reminder, { ...props, key: props.sessionId })))
      },
    }
  },
})
