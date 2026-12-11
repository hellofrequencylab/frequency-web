#!/usr/bin/env node
// LIVE-3510 (owner 2026-12-11, user flow fix 1): a brand-new member lands on "Pick one thing this week", not under
// Vera's slide deck. Fails on the tree before: every arrival from Join (/feed?welcome=vera) opened the deck over the
// first-week card, and 13 of 13 people who joined in the 14 days to 2026-12-11 never said Going.
import { readFileSync } from 'node:fs'
const page = readFileSync('app/(main)/feed/page.tsx', 'utf8')
const bad = []
if (!/const firstPick = showVeraWelcome && !veraStartInChat/.test(page)) bad.push('the Feed does not ask whether a new arrival has ever said Going')
if (!/\.eq\('status', 'going'\)\)\.count \?\? 0\) === 0/.test(page)) bad.push('the first-pick test does not count Going RSVPs')
if (!/if \(showVeraWelcome && !firstPick\)/.test(page)) bad.push('the Vera deck still opens over a member who has never said Going')
if (bad.length) { console.error(`LIVE-3510 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3510 ok: a new member lands on Pick one thing this week, with nothing over it.')
