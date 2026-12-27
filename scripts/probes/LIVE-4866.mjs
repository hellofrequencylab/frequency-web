// LIVE-4866: a draft event opens its full editor from every list. Fails when the poster draft editor 404s a
// draft the caller hosts (or opens a full-form draft in the cut-down poster editor), or when the Space
// calendar gives a draft event no door to its page.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const page = read('app/(main)/events/drafts/[id]/page.tsx')
const adapters = read('lib/calendar/planner/adapters.ts')
const bad = []
if (!/if \(!draft \|\| draft\.source === 'manual'\)/.test(page) || !/redirect\(`\/events\/\$\{slug\}`\)/.test(page))
  bad.push('the draft editor does not send other drafts to their event page')
if (!/eventHref: \(ev\.layer \?\? 'events'\) === 'events' && !ev\.entryId && kind !== 'cancelled'/.test(adapters))
  bad.push('a draft event on the calendar has no door')
if (!read('lib/calendar/planner/adapters.test.ts').includes('LIVE-4866')) bad.push('the LIVE-4866 test is missing')
if (bad.length) {
  console.error('LIVE-4866: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4866: draft events open their full editor from My events, Drafts and the Space calendar')
