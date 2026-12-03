import test from 'node:test'
import assert from 'node:assert/strict'
import { load } from './helpers.js'
import { Config } from '../index.js'

const { measure, historicalTotals, historicalState } = load(
  'index.js',
  ['completedCompaction', 'measure', 'historicalTotals', 'historicalState'],
  'const tokenCount = value => Number.isSafeInteger(value) && value >= 0',
)

const validate = input => Config['~standard'].validate(input)
const msg = (turn, time, usage) => ({ type: 'assistant/message', time, data: { turn, usage } })
const end = (turn, time, kind) => ({ type: 'turn/end', time, data: { turn, reason: kind ? { kind } : undefined } })
const compacted = (error) => ({ type: 'compaction/end', data: { error } })

test('Config: defaults are 45 minutes, 30,000 tokens, status line off', () => {
  assert.deepEqual(validate(undefined).value, { idleMinutes: 45, minPromptTokens: 30_000, showStatus: false })
  assert.deepEqual(validate({}).value, { idleMinutes: 45, minPromptTokens: 30_000, showStatus: false })
})

test('Config: accepts positive integer overrides', () => {
  assert.deepEqual(validate({ idleMinutes: 1, minPromptTokens: 1000 }).value, { idleMinutes: 1, minPromptTokens: 1000, showStatus: false })
  assert.deepEqual(validate({ idleMinutes: 10 }).value, { idleMinutes: 10, minPromptTokens: 30_000, showStatus: false })
  assert.equal(validate({ showStatus: true }).value.showStatus, true)
  assert.ok(validate({ showStatus: 'yes' }).issues)
})

test('Config: rejects zero, negatives, floats, strings and non-objects', () => {
  for (const bad of [0, -5, 1.5, '45', null, NaN]) {
    const r = validate({ idleMinutes: bad })
    assert.ok(r.issues?.length, `idleMinutes=${String(bad)} should be rejected`)
  }
  for (const bad of [null, 'x', 5, []]) assert.ok(validate(bad).issues?.length)
})

test('measure: prompt = uncached input + cache reads + cache writes', () => {
  assert.deepEqual(measure({ inputTokens: 100, cacheReadTokens: 900, cacheWriteTokens: 50 }), { promptTokens: 1050, cacheReadTokens: 900 })
  assert.deepEqual(measure({ inputTokens: 100 }), { promptTokens: 100, cacheReadTokens: null })
})

test('measure: rejects missing or invalid counts', () => {
  assert.equal(measure(undefined), null)
  assert.equal(measure({}), null)
  assert.equal(measure({ inputTokens: -1 }), null)
  assert.equal(measure({ inputTokens: 1.5 }), null)
  assert.equal(measure({ inputTokens: 10, cacheReadTokens: -1 }), null)
  assert.equal(measure({ inputTokens: 10, cacheWriteTokens: 'a' }), null)
})

test('historicalTotals: sums cache reads / prompt over the whole session', () => {
  const t = historicalTotals([
    msg(1, 1, { inputTokens: 100, cacheReadTokens: 900 }),
    msg(2, 2, { inputTokens: 50, cacheReadTokens: 1950 }),
  ])
  assert.deepEqual(t, { prompt: 3000, read: 2850 })
})

test('historicalTotals: skips requests without cache data and non-message events', () => {
  const t = historicalTotals([
    msg(1, 1, { inputTokens: 100, cacheReadTokens: 900 }),
    msg(2, 2, { inputTokens: 10 }),
    msg(3, 3, undefined),
    end(3, 4),
  ])
  assert.deepEqual(t, { prompt: 1000, read: 900 })
})

test('historicalTotals: is not reset by a compaction', () => {
  const t = historicalTotals([
    msg(1, 1, { inputTokens: 100, cacheReadTokens: 900 }),
    compacted(undefined),
    msg(2, 2, { inputTokens: 50, cacheReadTokens: 450 }),
  ])
  assert.deepEqual(t, { prompt: 1500, read: 1350 })
})

test('historicalState: uses the latest assistant message', () => {
  const s = historicalState([
    msg(1, 1000, { inputTokens: 10, cacheReadTokens: 90 }),
    msg(2, 2000, { inputTokens: 20, cacheReadTokens: 180 }),
  ])
  assert.deepEqual(s, { promptTokens: 200, cacheReadTokens: 180, idleSince: 2000, lastRequestAt: 2000 })
})

test('historicalState: idle starts at the later of reply and turn end', () => {
  const s = historicalState([msg(1, 1000, { inputTokens: 10 }), end(1, 5000)])
  assert.equal(s.idleSince, 5000)
  assert.equal(s.lastRequestAt, 1000)
})

test('historicalState: an interrupted or forked turn end is ignored', () => {
  for (const kind of ['interrupted', 'forked']) {
    const s = historicalState([msg(1, 1000, { inputTokens: 10 }), end(1, 5000, kind)])
    assert.equal(s.idleSince, 1000, kind)
  }
})

test('historicalState: a completed compaction hides the old state', () => {
  assert.equal(historicalState([msg(1, 1000, { inputTokens: 10 }), compacted(undefined)]), null)
})

test('historicalState: a failed compaction does not hide it', () => {
  assert.ok(historicalState([msg(1, 1000, { inputTokens: 10 }), compacted(new Error('x'))]))
})

test('historicalState: null when there is no usable assistant message', () => {
  assert.equal(historicalState([]), null)
  assert.equal(historicalState([msg(1, 1000, undefined)]), null)
  assert.equal(historicalState([msg(1, NaN, { inputTokens: 10 })]), null)
})
