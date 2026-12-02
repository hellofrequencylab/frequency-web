#!/usr/bin/env node
// SCAN-1503: the morning digest's two read limits. FAILS while (a) a Space's open to-dos are read as the
// newest 500 of every status and filtered after, so a Space with many done to-dos loses its open ones, or
// (b) the run takes the first N teammates off the list, so quiet people use up the cap and anyone past it
// never gets a digest, with nothing logged.
import { readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) => readFileSync(new URL(p, root), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const f = []
const digest = code('lib/work/today-digest.ts')
const tasks = code('lib/crm/tasks.ts')
const core = code('lib/work/today-digest-core.ts')
const route = code('app/api/cron/today-digest/route.ts')

if (!/listTasks\(\{[^}]*status: 'open'[^}]*\}\)/.test(digest)) f.push('the digest does not ask for open to-dos only')
if (!/if \(filter\.status\) q = q\.eq\('status', filter\.status\)/.test(tasks)) f.push('listTasks cannot filter by status in the query')
if (/recipients\.slice\(0, limit\)/.test(digest)) f.push('the run still takes the first N teammates off the list')
if (!/export function pickDigestRecipients/.test(core) || !/pickDigestRecipients\(/.test(digest)) f.push('the cap is not spent only on people with a digest to send')
if (!/work\.today_digest\.deferred/.test(digest)) f.push('a cut-off run is not logged')
if (!/deferred: result\.deferred/.test(route)) f.push('the cron does not report how many digests were deferred')

if (f.length) {
  console.error(`FAIL SCAN-1503\n- ${f.join('\n- ')}`)
  process.exit(1)
}
console.log('PASS SCAN-1503')
