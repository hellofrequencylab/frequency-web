// LIVE-3500 probe: a listing Frequency put up for an organizer who has not claimed it says so on every event page
// (owner 2026-12-11: "clearly noted that the organizer has not claimed this event and they should check with the
// creator for details"), and the signed-out share page stops offering a guest RSVP for it (the LIVE-3252 rule the
// member page already kept). Fails on main: the public page never read the unclaimed state and showed "I'm coming".
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const notice = read('components/events/unclaimed-listing-notice.tsx')
const state = read('lib/events/public-listed-state.ts')
const pub = read('app/(public)/events/[slug]/page.tsx')
const member = read('app/(main)/events/[slug]/event-member-page.tsx')
const cta = read('app/(main)/events/[slug]/claim-request-cta.tsx')

assert.ok(/hasn&rsquo;t claimed this listing yet/.test(notice) && /check with/.test(notice) && /Are you the organizer\?/.test(notice), 'the notice does not say unclaimed, check with the organizer, and offer the claim')
assert.ok(/posted_by_profile_id/.test(state) && /claimed_at/.test(state) && !/claim_token:\s*row/.test(state), 'the public read does not follow the member rule, or leaks the token')
assert.ok(/loadPublicListedState\(event\.id\)/.test(pub) && /<UnclaimedListingNotice/.test(pub), 'the share page does not show the notice')
assert.ok(/listed \? \(\s*<ListedForOrganizer/.test(pub), 'the share page still offers a guest RSVP on an unclaimed listing')
assert.ok(/<UnclaimedListingNotice/.test(member) && /\{unclaimedNotice\}/.test(member), 'the member page does not show the notice')
assert.ok(/id="claim"/.test(cta), 'the claim box has no #claim anchor for the notice to point at')
console.log('LIVE-3500 ok')
