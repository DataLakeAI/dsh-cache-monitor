// Load pure helper functions out of the shipped source files without changing
// them (the plugin entry points are not meant to export these).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

export const root = join(dirname(fileURLToPath(import.meta.url)), '..')

// Cut `function <name>(...) {...}` out of `file`. The closing brace must sit at
// the same indentation as the `function` keyword.
export function extract(file, name) {
  const src = readFileSync(join(root, file), 'utf8')
  const start = src.search(new RegExp(`^( *)function ${name}\\(`, 'm'))
  if (start < 0) throw new Error(`function ${name} not found in ${file}`)
  const indent = /^( *)/.exec(src.slice(start))[1]
  const end = src.indexOf(`\n${indent}}\n`, start)
  if (end < 0) throw new Error(`end of ${name} not found in ${file}`)
  return src.slice(start, end + indent.length + 2)
}

export function load(file, names, prelude = '') {
  const body = names.map(n => extract(file, n)).join('\n')
  return new Function(`${prelude}\n${body}\nreturn { ${names.join(', ')} }`)()
}
