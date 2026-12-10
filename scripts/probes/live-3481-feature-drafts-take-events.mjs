#!/usr/bin/env node
// LIVE-3481: feature_drafts must accept the event and series builders, or Post Your Event and Start a Series drafts
// are refused at the insert (no cross-device finish, no come-back reminders). Reads the newest migration that sets
// feature_drafts_feature_check and the pgTAP suite that proves an event draft inserts.
import { readdirSync, readFileSync } from 'node:fs'

const dir = new URL('../../supabase/migrations/', import.meta.url)
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
let last = null
for (const f of files) {
  const sql = readFileSync(new URL(f, dir), 'utf8')
  if (/feature_drafts/.test(sql) && /feature\s+in\s*\(/.test(sql)) last = { f, sql }
}
const bad = []
const list = last ? /feature\s+in\s*\(([^)]*)\)/.exec(last.sql.slice(last.sql.lastIndexOf('feature_drafts')))?.[1] ?? '' : ''
if (!/'event'/.test(list) || !/'series'/.test(list)) bad.push(`the newest feature_drafts check (${last?.f ?? 'none'}) does not allow event and series`)
const tap = readFileSync(new URL('../../supabase/tests/feature_drafts.test.sql', import.meta.url), 'utf8')
if (!/values \('event'/.test(tap)) bad.push('pgTAP does not prove an event draft inserts')
if (bad.length) {
  console.error('LIVE-3481: ' + bad.join('; '))
  process.exit(1)
}
console.log(`LIVE-3481: feature_drafts takes event and series drafts (${last.f})`)
