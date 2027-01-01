import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = f => readFileSync(f, 'utf8')
for (const [file, id] of [['app/(main)/events/guest-rsvp-actions.ts', 'input'], ['app/(marketing)/rsvp/[token]/actions.ts', 'invite']]) {
  const door = read(file)
  const rpc = door.indexOf("rpc('capture_guest_rsvp'")
  assert.ok(rpc >= 0 && door.indexOf(`scheduleGuestHostNotice(${id}.eventId, email)`) > rpc)
}
const notice = read('lib/events/host-rsvp-notice.ts')
assert.ok(notice.includes(".eq('event_id', eventId).eq('guest_email', email)") && notice.includes("seat?.status !== 'going'"))
assert.ok(notice.includes("seat.approval_status === 'pending' ? 'rsvp_request'") && notice.includes('guest-rsvp:${seat.id}'))
assert.ok(read('lib/notifications/event-notice.ts').includes("only: ['inapp']"))
assert.ok(read('lib/notifications/inapp.ts').includes('dedupe_key: dedupeKey'))
