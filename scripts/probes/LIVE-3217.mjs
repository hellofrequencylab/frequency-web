#!/usr/bin/env node
// LIVE-3217 (funnel repair 2026-12-08): a signed-out organizer who taps "Claim this event" lands on /join with
// ?next=/events/<slug>?claim=<token>. The join card read "Join the beta" with no word of their event, right after a
// banner promising one tap. Fails while /join does not read the claimed event's title for the card, or the card
// does not name it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const page = readFileSync('app/join/(induction)/page.tsx', 'utf8')
const store = readFileSync('lib/events/event-drafts.ts', 'utf8')
const ind = readFileSync('app/join/(induction)/induction.tsx', 'utf8')
const card = readFileSync('components/frequency/site/pages/join/frequency-join.tsx', 'utf8')
assert.ok(/export async function claimTitleFor\(/.test(store) && /import \{ claimTitleFor \} from '@\/lib\/events\/event-drafts'/.test(page), '/join does not resolve the claim link to its event')
assert.ok(/\.eq\('claim_token', m\[2\]\)/.test(store) && /ev\.slug !== m\[1\] \|\| ev\.host_id \|\| ev\.claimed_at \|\| ev\.removed_at/.test(store), 'the title is read without checking the token still names that unclaimed event')
assert.ok(/claimFor=\{claimFor\}/.test(page), '/join does not pass the claimed event to the card')
assert.ok(/claimFor=\{props\.claimFor\}/.test(ind), 'the induction drops the claimed event on the Frequency card')
assert.ok(/'Claim your event'/.test(card) && /<b>\{claimFor\}<\/b> is yours once you join/.test(card), 'the join card does not name the event being claimed')
console.log('LIVE-3217: an organizer joining to claim sees their event named on the join card')
