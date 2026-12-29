import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(path, 'utf8')
const source = read('components/loom/loom-picker.tsx')
assert.ok(source.includes("generatedOnly: view === 'elements'"))
assert.match(source, /if \(!live\) return[\s\S]*?setAssets[\s\S]*?live = false[\s\S]*?clearTimeout\(timer\)/)
assert.match(source, /typing \? setTimeout\(load, 300\)/)
assert.match(source, /if \(!typing\) void load\(\)/)
