// LIVE-3546: an unclaimed listing (no RSVP, LIVE-3252) offers a free "Remind me" on both event pages, and the
// action queues one reminder email for about a day before, deduped per address and event.
import { existsSync, readFileSync } from 'node:fs'

const fails = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const box = read('components/events/listed-for-organizer.tsx')
const member = read('app/(main)/events/[slug]/event-member-page.tsx')
const share = read('app/(public)/events/[slug]/page.tsx')
const action = read('app/(main)/events/listing-reminder-actions.ts')
const pure = read('lib/events/listing-reminder.ts')
const email = read('lib/email.ts')

if (!box.includes('remind')) fails.push('ListedForOrganizer has no remind slot')
if (!/<ListingRemindMe[^>]*eventId=\{event\.id\}/.test(member)) fails.push('member event page does not offer Remind me on a listing')
if (!/<ListingRemindMe[^>]*eventId=\{event\.id\}/.test(share)) fails.push('share page does not offer Remind me on a listing')
if (!action.includes("held:         'reminder'") || !action.includes('runAfter: sendAt') || !action.includes('listingReminderDedupeKey')) fails.push('action does not queue one deduped reminder')
if (!action.includes('!ev.claimed_at') || !action.includes('!ev.host_id')) fails.push('action is not limited to unclaimed listings')
if (/['"`,\s]location['"`,]/.test(action.match(/\.select\('([^']*)'\)/)?.[1] ?? '')) fails.push('action selects events.location on the session client')
if (!pure.includes('LISTING_REMINDER_LEAD_MS = 24 * HOUR_MS')) fails.push('reminder is not a day before')
if (!email.includes("held?:        'rsvp' | 'ticket' | 'reminder'") || !email.includes('}, params.queue)')) fails.push('guest reminder email has no reminder variant or queue options')

if (fails.length) {
  console.error('LIVE-3546 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3546 ok: unclaimed listings offer a free Remind me')
