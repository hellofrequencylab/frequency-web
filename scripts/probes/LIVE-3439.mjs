#!/usr/bin/env node
// LIVE-3439 (owner 2026-12-10 user path scan, "fix any missed connections"). Consequence: a guest who taps Going on a
// QR invite (/rsvp/<token>) gets a seat and the guest RSVP receipt email, like the event page's guest form. Before, the
// answer landed only on the inviter's guest list: no email, no seat, no reminder, nothing to claim at sign-up.
import { readFileSync } from 'node:fs'

const src = readFileSync('app/(marketing)/rsvp/[token]/actions.ts', 'utf8')
const bad = []
if (!/rpc\('capture_guest_rsvp'/.test(src)) bad.push('the QR invite never seats the guest (capture_guest_rsvp)')
if (!/sendGuestRsvpReceipt\(invite\.eventId, email\)/.test(src)) bad.push('the QR invite never sends the guest RSVP receipt')
if (bad.length) {
  console.error(`LIVE-3439 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3439 ok: a QR invite Going seats the guest and sends the receipt')
