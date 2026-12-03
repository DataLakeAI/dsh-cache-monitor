import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

export const name = 'dsh-cache-monitor'
export const inject = ['profileContext']

const defaults = { idleMinutes: 45, minPromptTokens: 30_000 }
const optionDefaults = { showStatus: false }

function configJsonSchema() {
  return {
    type: 'object',
    properties: {
      ...Object.fromEntries(Object.entries(defaults).map(([key, defaultValue]) => [
        key,
        { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER, default: defaultValue },
      ])),
      showStatus: { type: 'boolean', default: optionDefaults.showStatus },
    },
  }
}

export const Config = {
  '~standard': {
    version: 1,
    vendor: name,
    jsonSchema: { input: configJsonSchema, output: configJsonSchema },
    validate(input) {
      if (input === undefined) return { value: { ...defaults, ...optionDefaults } }
      if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        return { issues: [{ message: 'Expected an object with reminder thresholds' }] }
      }

      const value = { ...defaults, ...optionDefaults }
      const issues = []
      for (const key of Object.keys(defaults)) {
        if (!Object.hasOwn(input, key)) continue
        const threshold = input[key]
        if (Number.isSafeInteger(threshold) && threshold >= 1) value[key] = threshold
        else issues.push({ path: [key], message: 'Expected a positive safe integer' })
      }
      if (Object.hasOwn(input, 'showStatus')) {
        if (typeof input.showStatus === 'boolean') value.showStatus = input.showStatus
        else issues.push({ path: ['showStatus'], message: 'Expected true or false' })
      }
      return issues.length ? { issues } : { value }
    },
  },
}

const tokenCount = value => Number.isSafeInteger(value) && value >= 0

function measure(usage) {
  if (!tokenCount(usage?.inputTokens)) return null
  const { inputTokens, cacheReadTokens, cacheWriteTokens } = usage
  if (cacheReadTokens !== undefined && !tokenCount(cacheReadTokens)) return null
  if (cacheWriteTokens !== undefined && !tokenCount(cacheWriteTokens)) return null

  // DSH reports uncached input, cache reads and cache writes as disjoint counts.
  const promptTokens = inputTokens + (cacheReadTokens ?? 0) + (cacheWriteTokens ?? 0)
  if (!tokenCount(promptTokens)) return null
  return { promptTokens, cacheReadTokens: cacheReadTokens ?? null }
}

function completedCompaction(event) {
  return event.type === 'compaction/end' && event.data.error === undefined
}

function historicalTotals(events) {
  const totals = { prompt: 0, read: 0 }
  for (const event of events) {
    if (event.type !== 'assistant/message') continue
    const usage = measure(event.data.usage)
    if (!usage || usage.cacheReadTokens === null) continue
    totals.prompt += usage.promptTokens
    totals.read += usage.cacheReadTokens
  }
  return totals
}

function historicalState(events) {
  let turnEnd
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index]
    if (completedCompaction(event)) return null
    if (event.type === 'turn/end') {
      const reason = event.data.reason?.kind
      turnEnd = reason === 'interrupted' || reason === 'forked' ? undefined : event
    }
    if (event.type !== 'assistant/message') continue

    const usage = measure(event.data.usage)
    if (!usage || !Number.isFinite(event.time)) return null
    const idleSince = turnEnd?.data.turn === event.data.turn && Number.isFinite(turnEnd?.time)
      ? Math.max(event.time, turnEnd.time)
      : event.time
    return { ...usage, idleSince, lastRequestAt: event.time }
  }
  return null
}

export async function apply(ctx, config) {
  // A locally installed bundle is linked from its source directory. Resolve
  // the Remote API from the running DSH installation to share its Cordis runtime.
  const requireFromDsh = createRequire(ctx.profileContext.installAnchor)
  const protocol = pathToFileURL(requireFromDsh.resolve('@deepseek-ai/dsh-typert-protocol'))
  const { Remote, TypertRemoteService } = await import(protocol.href)

  let markView
  Remote({ name: 'view', resources: { session: sessionId => sessionId } })(undefined, {
    name: 'view',
    addInitializer(initializer) {
      markView = initializer
    },
  })

  class CacheMonitor extends TypertRemoteService {
    constructor(ctx, { idleMinutes, minPromptTokens, showStatus }) {
      super(ctx, 'cacheMonitor')
      markView.call(this)
      this.sessions = new Map()
      this.history = new WeakMap()
      // Whole-session cumulative usage; survives compaction, unlike `sessions`.
      this.totals = new Map()
      this.thresholds = { idleMinutes, minPromptTokens, showStatus }

      ctx.on('session/event', (session, event) => {
        if (completedCompaction(event)) {
          this.sessions.set(session.id, null)
          return
        }
        if (event.type !== 'assistant/message') return
        const state = this.stateFor(session.id)
        state.lastRequestAt = event.time
        const usage = measure(event.data.usage)
        state.promptTokens = usage?.promptTokens ?? null
        state.cacheReadTokens = usage?.cacheReadTokens ?? null
        let totals = this.totals.get(session.id)
        if (!totals && !ctx.get('sessionQuery')) {
          totals = { prompt: 0, read: 0 }
          this.totals.set(session.id, totals)
        }
        if (totals && usage && usage.cacheReadTokens !== null) {
          totals.prompt += usage.promptTokens
          totals.read += usage.cacheReadTokens
        }
      }, { global: true })

      ctx.on('agent/status', ({ agent, status }) => {
        const state = this.stateFor(agent.session.id)
        state.idleSince = status === 'idle' ? state.idleSince ?? Date.now() : null
      }, { global: true })

      ctx.on('session/disposed', session => {
        this.sessions.delete(session.id)
        this.totals.delete(session.id)
      }, { global: true })
    }

    stateFor(sessionId) {
      let state = this.sessions.get(sessionId)
      if (!state) {
        state = { idleSince: null, lastRequestAt: null, promptTokens: null, cacheReadTokens: null }
        this.sessions.set(sessionId, state)
      }
      return state
    }

    withThresholds(sessionId, state) {
      if (!state) return null
      const totals = this.totals.get(sessionId)
      return {
        ...state,
        ...this.thresholds,
        totalPromptTokens: totals?.prompt ?? null,
        totalCacheReadTokens: totals?.read ?? null,
      }
    }

    async view(sessionId, signal) {
      const query = ctx.get('sessionQuery')
      if (this.sessions.has(sessionId)) {
        if (!this.totals.has(sessionId) && query) await this.readHistory(query, sessionId, signal)
        return this.withThresholds(sessionId, this.sessions.get(sessionId))
      }
      return query ? this.readHistory(query, sessionId, signal) : null
    }

    async readHistory(query, sessionId, signal) {
      let observation
      try {
        observation = await query.observeSession(sessionId, { signal, projectionMode: 'none' })
        const { events } = observation
        if (!this.totals.has(sessionId)) this.totals.set(sessionId, historicalTotals(events))
        if (this.sessions.has(sessionId)) return this.withThresholds(sessionId, this.sessions.get(sessionId))
        if (!this.history.has(events)) this.history.set(events, historicalState(events))
        return this.withThresholds(sessionId, this.history.get(events))
      } catch (error) {
        if (error?.code === 'SESSION_QUERY_SESSION_NOT_FOUND') return null
        throw error
      } finally {
        observation?.[Symbol.dispose]()
      }
    }
  }

  new CacheMonitor(ctx, config)
}
