import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const source = readFileSync('lib/apps/tool-hosts.ts','utf8')
for (const reason of ['reserved','current','former','domain','incomplete']) assert.ok(source.includes("conflicts.push('" + reason + "')"))
assert.match(source, /taskOrder.map/)
assert.match(source, /maps: 'mindmap'/)
assert.match(source, /partner: 'partners'/)
