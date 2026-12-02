import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { root } from './helpers.js'

const read = f => readFileSync(join(root, f), 'utf8')
const pkg = JSON.parse(read('package.json'))

test('package.json: every file it points at exists', () => {
  const targets = [
    ...Object.values(pkg.exports).filter(v => !v.includes('*')),
    pkg.main,
    pkg.dsh.bundle.patch,
    ...pkg.files.filter(f => !f.includes('*')),
  ]
  for (const t of targets) assert.ok(existsSync(join(root, t)), `${t} is missing`)
})

test('package.json: declares a bundle manifest (required by the plugin registry)', () => {
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.ok(pkg.keywords.includes('dsh-plugin'))
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.private, undefined, 'must not be private to publish to npm')
})

test('CHANGELOG: top entry matches package.json version', () => {
  const top = /^## (\d+\.\d+\.\d+)/m.exec(read('CHANGELOG.md'))
  assert.equal(top?.[1], pkg.version)
})

test('locale: zh and en have the same keys', () => {
  const keys = o => Object.entries(o).flatMap(([k, v]) => typeof v === 'object' ? keys(v).map(x => `${k}.${x}`) : [k])
  assert.deepEqual(keys(JSON.parse(read('locale/zh.json'))), keys(JSON.parse(read('locale/en.json'))))
})

test('README: relative links and images point at existing files', () => {
  for (const f of ['README.md', 'README.en.md']) {
    for (const m of read(f).matchAll(/\]\(([^)#\s]+)/g)) {
      if (/^https?:/.test(m[1])) continue
      assert.ok(existsSync(join(root, m[1])), `${f}: ${m[1]} is missing`)
    }
  }
})

test('no personal paths or addresses in tracked source', () => {
  for (const f of ['index.js', 'client.js', 'package.json', 'README.md', 'README.en.md', 'CHANGELOG.md']) {
    assert.doesNotMatch(read(f), /\/Users\/|@gmail\.com|@qq\.com/, f)
  }
})
