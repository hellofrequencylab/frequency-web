// LIVE-2844: a guest who picks a walkthrough time is a Deal at once, with where they came from. Fails on the
// tree before: the guest hold sent only the confirm email, and the lead and deal waited for the confirm click,
// so a guest who never clicked left nothing in Deals (signup audit 2026-12-02, gap 2 and gap 4).
import { readFileSync } from 'node:fs'

const booking = readFileSync('lib/spaces/booking.ts', 'utf8')
const deal = readFileSync('lib/crm/creator-deal.ts', 'utf8')
const guest = booking.slice(booking.indexOf('export async function createGuestBooking('), booking.indexOf('function mintGuestConfirmToken('))
const held = deal.slice(deal.indexOf('export async function onCreatorCallHeld('), deal.indexOf('export async function onCreatorCallBooked('))
const bad = []
if (!/onCreatorCallHeld\(\{/.test(guest)) bad.push('a guest walkthrough hold does not open the Deal')
if (!/resolveAcquisition\(\)/.test(guest)) bad.push('the hold does not carry where the guest came from')
if (!/serviceTypeId !== CREATOR_CALL_SERVICE_ID\) return out/.test(held)) bad.push('other services would open Frequency deals')
if (!/captureLead\(\{[\s\S]*acquisition/.test(held)) bad.push('the lead does not keep the utm and channel')
if (!/createDealForCapturedLead\(\{[\s\S]*source: 'creator_call'/.test(held)) bad.push('no deal opens for a held walkthrough')
if (/moveCreatorDeal/.test(held)) bad.push('a hold moves the deal to Call booked before it is confirmed')
if (bad.length) {
  console.error(bad.map((b) => `✗ ${b}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-2844: a held walkthrough is a Deal at once, with its source')
