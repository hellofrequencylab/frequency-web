#!/usr/bin/env node
// LIVE-3219 (owner card 2026-12-08, "Founding Year plus course by Dec 31"): December funnels pitch one offer, the
// Founding Year, with The Business of Community included when paid by December 31. The builder closer says it (the
// course line read at render through bocBonusLive, so it drops off after Dec 31) and the /pricing seat buttons claim
// a Founding Year, not the monthly seat. Other plans stay on /pricing. Fails on the tree before.
import { readFileSync } from 'node:fs'
const bad = []
const step = readFileSync('components/frequency/site/pages/feature-builder/paid-step.tsx', 'utf8')
if (!/bocBonusLive\(\)/.test(step) || !/The Business of Community course/.test(step)) bad.push('the builder closer does not include the course by Dec 31')
// LIVE-3641 (owner 2026-12-11, "pricing is clear"): the closer says the shared plain Founding Year line instead.
if (!/FOUNDING_YEAR_PLAIN_LINE/.test(step)) bad.push('the builder closer does not name the Founding Year')
if (/\$\d|\d+\s?%/.test(step)) bad.push('the builder closer types a price')
const page = readFileSync('components/frequency/site/pages/pricing/frequency-pricing.tsx', 'utf8')
if (/claimMonth/.test(page)) bad.push('/pricing still leads hosts to the monthly seat')
if ((page.match(/CLAIM_HREF\.business, label: 'Claim a Founding Year seat'|href=\{CLAIM_HREF\.business\}>\s*Claim a Founding Year seat/g) || []).length < 2) bad.push('the /pricing hero and closer do not claim a Founding Year')
if (bad.length) { console.error(`LIVE-3219 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3219 ok: one December offer, the Founding Year with the course by Dec 31.')
