#!/usr/bin/env node
// LIVE-4230 (owner card 2026-12-16 "Move the code after payment"): a visitor buying a Founding Year gives an email and
// goes straight to the card. The account is made from the email and signed in only after the card is paid, from the
// paid Checkout Session (once). An address that already has an account still takes the sign-in code first.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const bad = []

const actions = code(read('lib/founder/pay-first-actions.ts'))
if (!/export async function startFounderGuestCheckout\(/.test(actions)) bad.push('there is no email-only Founding Year checkout')
if (!/user_metadata\?\.founder_guest !== true\) return ok\(\{ needsCode: true \}\)/.test(actions)) bad.push('an existing account is not sent to the sign-in code first')
if (!/signOut\(\{ scope: 'local' \}\)/.test(actions)) bad.push('the email-only checkout leaves the browser signed in before payment')
if (!/export async function finishFounderGuest\(/.test(actions) || !/guestSignInAllowed\(\{/.test(actions)) bad.push('paying does not sign the buyer in from the paid session')
if (!/\{ \.\.\.marker, guest: false \}/.test(actions)) bad.push('a paid session can sign someone in more than once')
if (!/sendFounderWelcomeEmail\(/.test(actions)) bad.push('the buyer gets no way back to their Space from another device')

const pure = code(read('lib/founder/pay-first.ts'))
if (!/export function guestSignInAllowed/.test(pure) || !/sessionStatus !== 'complete'/.test(pure) || !/paid === owner/.test(pure)) bad.push('the paid-session sign-in is not checked against a complete session and the owner address')

const card = code(read('components/founder/founder-pay-first.tsx'))
if (!/startFounderGuestCheckout\(\{ plan, period, email: address/.test(card)) bad.push('the email step does not go straight to the card')
if (!/r\.data\.needsCode\) await sendCode\(address\)/.test(card)) bad.push('an existing account is not asked for the code')
if (!/finishFounderGuest\(session\.sessionId/.test(card)) bad.push('the card form does not finish the guest sign-in once paid')

if (!/export async function sendFounderWelcomeEmail/.test(read('lib/email.ts'))) bad.push('there is no Founder welcome email')

if (bad.length) {
  console.error('LIVE-4230 open:\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-4230 holds: a visitor pays a Founding Year with only an email, and is signed in from the paid session.')
