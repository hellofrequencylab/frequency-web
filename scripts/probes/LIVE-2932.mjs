// LIVE-2932: founder outreach has ONE source of copy (relaxed, human, first email with no booking link) that
// Vera's first touch and the Frequency personal sequences read.
import { existsSync, readFileSync } from 'node:fs'
const f = 'lib/crm/founder-outreach-copy.ts'
if (!existsSync(f)) { console.error('LIVE-2932 FAIL: no lib/crm/founder-outreach-copy.ts'); process.exit(1) }
const s = readFileSync(f, 'utf8')
const fails = []
const need = (ok, m) => { if (!ok) fails.push(m) }
need(/export const FOUNDER_SEQUENCES/.test(s), 'no FOUNDER_SEQUENCES')
for (const k of ['listed_event', 'come_host', 'met']) need(s.includes(`${k}: {`), `no ${k} sequence`)
need(/export function founderSequenceForSource/.test(s), 'no source to sequence mapping')
need(!/[–—]/.test(s), 'an em or en dash in the copy')
need(existsSync('lib/crm/founder-outreach-copy.test.ts'), 'no copy test')
if (fails.length) { console.error('LIVE-2932 FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('LIVE-2932 ok: founder outreach copy lives in one place.')
