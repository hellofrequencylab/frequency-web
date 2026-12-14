// SCAN-1621: the event settings rail says WHY a save was refused. Production logged "End time must be after the start
// time." thrown from updateEventSettings on /events/[slug]/full (2026-12-12); a thrown server-action message is
// redacted in production, so the host saw only "Could not save". The fixable refusals now return { error }, which the
// rail autosave shows word for word (refusalOf, SCAN-1466).
import { readFileSync } from 'node:fs'
const fail = (m) => { console.error('SCAN-1621: ' + m); process.exit(1) }
const src = readFileSync('app/(main)/events/admin-actions.ts', 'utf8')
const fn = src.slice(src.indexOf('export async function updateEventSettings'))
const body = fn.slice(0, fn.indexOf('\nexport '))
for (const msg of ['End time must be after the start time.', 'Title is required.', 'You can only add an event to a Journey you run.']) {
  if (!body.includes(`return refuse('${msg}')`)) fail(`"${msg}" is still thrown, so the host never reads it`)
}
if (!body.includes('if (recurrenceError) return refuse(recurrenceError)')) fail('a repeat rule refusal is still thrown')
console.log('ok')
