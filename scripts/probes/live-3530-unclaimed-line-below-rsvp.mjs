// LIVE-3530 probe: on the event page a visitor sees, the unclaimed-listing notice is one quiet line under the
// date and RSVP, not a box above the title (owner card 2026-12-11 "Move it below RSVP, one line"). 29 of the
// next 30 public events were unclaimed, so the notice had become the first thing nearly every visitor read.
// Fails on main: the notice renders in the `notices` slot, above the title, as a bordered box.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const member = read('app/(main)/events/[slug]/event-member-page.tsx')
const notice = read('components/events/unclaimed-listing-notice.tsx')

// Each notices={<>...</>} slot ends at its fragment's close.
const noticesSlots = member.split('notices={').slice(1).map((s) => s.slice(0, s.search(/<\/>\s*\n\s*\}/)))
for (const slot of noticesSlots) assert.ok(!/unclaimedNotice/.test(slot), 'the unclaimed notice still renders above the title')
const actionRow = member.slice(member.indexOf('actionRow={'), member.indexOf('// [A2] attendance-mode pill.'))
assert.ok(/<FqEventActionRow[\s\S]*\{unclaimedNotice \?/.test(actionRow), 'the unclaimed line is not under the RSVP action row')
assert.ok(/joinActions\}\s*\{unclaimedNotice\}/.test(member), 'the themed body does not place the line after the join box')
assert.ok(/^\s*<p className="text-body-sm text-muted" role="note" data-unclaimed-notice>/m.test(notice) && !/rounded-card border/.test(notice), 'the notice is still a box, not one line')
console.log('LIVE-3530 ok')
