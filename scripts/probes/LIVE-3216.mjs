#!/usr/bin/env node
// LIVE-3216 (funnel repair 2026-12-08): "Pay yearly for your Founding Year" on /pricing lands on the builder with
// ?plan=business&period=year. The builder named the monthly seat for period=month but fell back to the generic
// "Free during the beta" line for the year, so the buyer of the biggest offer lost its price, its dates and its lock
// on arrival. Fails while the builder has no Founding Year note read off FOUNDING_YEAR.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const s = readFileSync('components/frequency/site/pages/create-space/create-space-studio.tsx', 'utf8')
assert.ok(/arrival\.period === 'year' && foundingYearOpen\(\)/.test(s), 'the builder does not recognise a Founding Year arrival')
assert.ok(/foundingYearClaim \? foundingYearLine\(\)/.test(s), 'a Founding Year arrival does not get its own note')
assert.ok(/FOUNDING_YEAR\.priceCents\.business/.test(s) && /FOUNDING_YEAR\.yearStartsLabel/.test(s), 'the note does not read the price and dates off FOUNDING_YEAR')
assert.ok(!/\$441|\b441\b/.test(s), 'the builder types the Founding Year price instead of reading it')
console.log('LIVE-3216: a Founding Year arrival sees its price, its paid year and the lock')
