#!/usr/bin/env node
// LIVE-3435. Consequence: an event that was removed (removed_at set) never shows in a listing, a feed, a
// Spotlight or a follower reminder, where its link would open a 404 (found live: /events listed
// tg-woman-within-circle-2026-12-12, removed 12-09, and its page 404ed).
import { readFileSync } from 'node:fs'

const want = {
  'app/(main)/events/index-data.ts': 4, // three listing reads + the existing head count
  'app/discover/events/_data.ts': 1,
  'lib/feed/frequency-home.ts': 1,
  'lib/spotlight/data.ts': 1,
  'lib/events/follower-reminders.ts': 1,
  'components/feed/feed-list.tsx': 1,
}
const bad = []
for (const [p, n] of Object.entries(want)) {
  const got = (readFileSync(p, 'utf8').match(/\.is\('removed_at', null\)/g) || []).length
  if (got < n) bad.push(`${p}: ${got} removed_at filters, want ${n}`)
}
if (bad.length) {
  console.error(`LIVE-3435 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3435 ok: removed events are filtered out of every listing')
