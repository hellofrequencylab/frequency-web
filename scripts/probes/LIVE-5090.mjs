import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const page = readFileSync('app/(main)/apps/mindmap-studio/to-dos/page.tsx', 'utf8')
const view = readFileSync('components/mindmap-studio/task-review.tsx', 'utf8')
assert.match(page, /review\.branches\.filter\(branch => branch\.id === idea\)/)
assert.match(page, /idea !== undefined && !branches\.length/)
assert.match(page, /branches=\{branches\}/)
assert.match(view, /assigned to you with no due date/)
assert.match(view, /reply.status === 'created'\) \{\s+observe\('calendar_handoff', \{ tool: 'maps' \}, \{ surface: 'tools', path: '\/apps\/mindmap-studio\/to-dos' \}\)/)
