#!/usr/bin/env node
// reset_season() under PostgREST's safeupdate hook (SCAN-1645). Question: can the season-go-live
// cron actually close a season? safeupdate refuses a DELETE with no WHERE clause, so the LATEST
// migration that defines reset_season() must carry none. Exit 1 (FAIL) while the gap stands.
import { readdirSync, readFileSync } from 'node:fs'

const dir = new URL('../../supabase/migrations/', import.meta.url)
const files = readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()
let latest = null
for (const n of files) {
  const s = readFileSync(new URL(n, dir), 'utf8')
  const i = s.search(/create or replace function public\.reset_season\(\)/i)
  if (i >= 0) latest = { n, body: s.slice(i, s.indexOf('$function$;', i) + 11) }
}
const f = []
if (!latest) f.push('no migration defines reset_season()')
else {
  const body = latest.body.replace(/--.*$/gm, '').replace(/\s+/g, ' ').toLowerCase()
  if (/delete from [a-z_."]+ *;/.test(body)) f.push(`${latest.n}: reset_season() has a DELETE with no WHERE clause, which safeupdate refuses, so the rollover rolls back`)
  if (!/delete from challenge_progress where true;/.test(body)) f.push(`${latest.n}: reset_season() no longer clears challenge_progress with an explicit WHERE`)
}
if (f.length) {
  console.log('FAIL SCAN-1645\n- ' + f.join('\n- '))
  process.exit(1)
}
console.log(`PASS SCAN-1645: reset_season() (${latest.n}) carries no bare DELETE`)
