#!/usr/bin/env node
// LIVE-3237 (funnel audit 2026-12-08): an organizer who taps Claim signed out, signs up and comes back is
// the host on arrival, with no second Claim tap. On prod that day 4 organizers had clicked a claim link in
// outreach and 0 Events were claimed in 30 days: the return from the sign-up showed the same banner again.
// A plain claim link must still claim nothing by itself (the accidental-claim fix).
// Fails on the tree before: the return path carries no claim_go and the button has no automatic mode.
import { readFileSync } from 'node:fs'
const bad = []
const page = readFileSync('app/(main)/events/[slug]/event-member-page.tsx', 'utf8')
const button = readFileSync('app/events/claim/[token]/claim-button.tsx', 'utf8')
const landing = readFileSync('app/events/claim/[token]/page.tsx', 'utf8')
if (!/const claimJoinHref =[\s\S]{0,400}&claim_go=1`, claimUtm\)/.test(page)) bad.push('the sign-up return path does not ask for the claim to finish')
if (!/const claimGo = sp\.claim_go === '1'/.test(page)) bad.push('the event page never reads claim_go')
const buttons = page.match(/<ClaimButton [^>]*\/>/g) ?? []
if (buttons.length < 2 || buttons.some((b) => !b.includes('auto={claimGo}'))) bad.push('a claim banner does not finish the claim on return')
if (!/auto = false/.test(button) || !/useEffect\(\(\) => \{\s*if \(!auto \|\| autoClaimStarted\) return/.test(button)) bad.push('the claim button has no once-only automatic mode that is off by default')
const card = readFileSync('components/frequency/site/pages/join/frequency-join.tsx', 'utf8')
if (/to tap Claim/.test(card)) bad.push('the join card still promises a second Claim tap')
if (/claim_go/.test(landing)) bad.push('the outreach claim link itself would claim on arrival')
if (bad.length) { console.error(`LIVE-3237 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3237 ok: a claim started before sign-up finishes on return, and a plain claim link still claims nothing.')
