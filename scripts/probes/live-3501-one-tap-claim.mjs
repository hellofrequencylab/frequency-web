// LIVE-3501 probe (owner card 2026-12-11 "Yes, one tap claim"): a signed-out organizer on the claim link we mailed
// them claims in one tap. The tap signs in only the address that token was mailed to (the listing contact or a
// founder outreach send in the last 90 days), runs the normal sign-in steps, claims, and mails that address a
// receipt with "Wasn't you? Reply". Anything unproven falls back to the sign-up door. Fails on main: signed out,
// Claim was a link to /join.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const recipient = read('lib/events/claim-recipient.ts')
const actions = read('app/events/claim/[token]/actions.ts')
const button = read('app/events/claim/[token]/claim-button.tsx')
const page = read('app/(main)/events/[slug]/event-member-page.tsx')
const email = read('lib/email.ts')

assert.ok(/organizer_contact/.test(recipient) && /space_drip_enrollments/.test(recipient) && /FRESH_DAYS = 90/.test(recipient), 'the mailed-address rule is missing')
assert.ok(/export async function claimByLinkAction/.test(actions), 'no one-tap claim action')
assert.ok(/claimRecipientEmail\(token\)/.test(actions) && /if \(!email\) return \{ fallback: true \}/.test(actions), 'one tap does not require the mailed address')
assert.ok(/generateLink\(\{ type: 'magiclink', email \}\)/.test(actions) && /verifyOtp\(\{ token_hash/.test(actions) && /finishSignIn\(/.test(actions), 'one tap does not sign in through the normal steps')
assert.ok(/sendEventClaimedReceiptEmail\(/.test(actions) && /Wasn't you\? Reply/.test(email), 'no receipt to the mailed address')
assert.ok(/claimByLinkAction\(token, utm\)/.test(button) && /router\.push\(oneTapFallbackHref\)/.test(button), 'the button has no one-tap mode with a fallback')
assert.ok(/if \(oneTapFallbackHref\) return/.test(button), 'a one-tap button could fire without a tap')
const signedOut = page.match(/oneTapFallbackHref=\{claimJoinHref \?\? '\/join'\}/g) ?? []
assert.ok(signedOut.length >= 2, 'a signed-out claim banner still links to the sign-up instead of one tap')
console.log('LIVE-3501 ok')
