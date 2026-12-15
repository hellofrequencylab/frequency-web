// LIVE-3532: after posting an event from /post-your-event, the done card asks the host to send it to people
// (a share button on the event's own page link), and ?done=1 opens on the event, not the Space.
import { readFileSync } from 'node:fs'

const studio = readFileSync('components/frequency/site/pages/feature-builder/feature-studio.tsx', 'utf8')
const page = readFileSync('app/(marketing)/post-your-event/page.tsx', 'utf8')
// LIVE-3949: the read-back moved to one shared helper so Start a Series opens on its event too.
const postedRead = readFileSync('lib/feature-builder/posted-event.ts', 'utf8')
const fails = []

const done = studio.match(/\{phase === 'done' \? \([\s\S]*?\{next\}/)
if (!done) fails.push('studio: no done card')
else {
  if (!/feature === 'event' && liveHref\?\.startsWith\('\/events\/'\)/.test(done[0])) fails.push('studio: share step not gated on a posted event')
  if (!/data-event-share-step/.test(done[0])) fails.push('studio: no share step in the done card')
  if (!/<ShareButton path=\{liveHref\}/.test(done[0])) fails.push('studio: share button does not share the event link')
  if (!/five people/.test(done[0])) fails.push('studio: no ask to send it to people')
}
if (!/import \{ ShareButton \} from '@\/components\/discover\/share-button'/.test(studio)) fails.push('studio: ShareButton not imported')
if (!/liveHref: posted \? `\/events\/\$\{posted\}` : `\/spaces\/\$\{newest\.slug\}`/.test(page)) fails.push('page: ?done=1 does not open on the posted event')
if (!/newestPostedEventSlug\(/.test(page) || !/\.eq\('host_id', profileId\)/.test(postedRead)) fails.push('page: posted event not read by host_id')

if (fails.length) {
  console.error('LIVE-3532 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3532 ok: posted event done card asks the host to send it to people')
