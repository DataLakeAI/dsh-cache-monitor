import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

export const name = 'dsh-cache-monitor'
export const inject = ['profileContext']

const defaults = { idleMinutes: 45, minPromptTokens: 30_000 }

function configJsonSchema() {
  return {
    type: 'object',
    properties: Object.fromEntries(Object.entries(defaults).map(([key, defaultValue]) => [
      key,
      { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER, default: defaultValue },
    ])),
  }
}

export const Config = {
  '~standard': {
    version: 1,
    vendor: name,
    jsonSchema: { input: configJsonSchema, output: configJsonSchema },
    validate(input) {
      if (input === undefined) return { value: { ...defaults } }
      if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        return { issues: [{ message: 'Expected an object with reminder thresholds' }] }
      }

      const value = { ...defaults }
      const issues = []
      for (const key of Object.keys(defaults)) {
        if (!Object.hasOwn(input, key)) continue
        const threshold = input[key]
        if (Number.isSafeInteger(threshold) && threshold >= 1) value[key] = threshold
        else issues.push({ path: [key], message: 'Expected a positive safe integer' })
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
    constructor(ctx, { idleMinutes, minPromptTokens }) {
      super(ctx, 'cacheMonitor')
      markView.call(this)
      this.sessions = new Map()
      this.history = new WeakMap()
      this.thresholds = { idleMinutes, minPromptTokens }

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
      }, { global: true })

      ctx.on('agent/status', ({ agent, status }) => {
        const state = this.stateFor(agent.session.id)
        state.idleSince = status === 'idle' ? state.idleSince ?? Date.now() : null
      }, { global: true })

      ctx.on('session/disposed', session => {
        this.sessions.delete(session.id)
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

    withThresholds(state) {
      return state ? { ...state, ...this.thresholds } : null
    }

    view(sessionId, signal) {
      if (this.sessions.has(sessionId)) return this.withThresholds(this.sessions.get(sessionId))
      const query = ctx.get('sessionQuery')
      return query ? this.readHistory(query, sessionId, signal) : null
    }

    async readHistory(query, sessionId, signal) {
      let observation
      try {
        observation = await query.observeSession(sessionId, { signal, projectionMode: 'none' })
        if (this.sessions.has(sessionId)) return this.withThresholds(this.sessions.get(sessionId))
        const { events } = observation
        if (!this.history.has(events)) this.history.set(events, historicalState(events))
        return this.withThresholds(this.history.get(events))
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
