import test from 'node:test'
import assert from 'node:assert/strict'
import { load } from './helpers.js'

const { formatCacheHit, formatTokens } = load('client.js', ['formatCacheHit', 'formatTokens'])

test('formatCacheHit: rounds to one decimal', () => {
  assert.equal(formatCacheHit(97, 100), '97%')
  assert.equal(formatCacheHit(2850, 3000), '95%')
  assert.equal(formatCacheHit(1, 3), '33.3%')
  assert.equal(formatCacheHit(0, 100), '0%')
  assert.equal(formatCacheHit(100, 100), '100%')
})

test('formatCacheHit: never shows a misleading 0% or 100%', () => {
  assert.equal(formatCacheHit(1, 100000), '<0.1%')
  assert.equal(formatCacheHit(99999, 100000), '>99.9%')
})

test('formatCacheHit: null when data is missing', () => {
  assert.equal(formatCacheHit(null, 100), null)
  assert.equal(formatCacheHit(undefined, 100), null)
  assert.equal(formatCacheHit(5, 0), null)
  assert.equal(formatCacheHit(5, null), null)
})

test('formatTokens: abbreviates to K from 1000 up', () => {
  assert.equal(formatTokens(999), '999')
  assert.equal(formatTokens(1000), '1K')
  assert.equal(formatTokens(75_400), '75K')
  assert.equal(formatTokens(342_000), '342K')
})
