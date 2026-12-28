#!/usr/bin/env node
// SEC-067: two taps on one event claim link cannot both run the claim's side effects. Aikido AI
// code audit 2026-12-28 (split from SEC-061): claimEvent's write was compare-and-set (host_id and
// claimed_at null) but its result was never read, so the losing tap still ran the series claim,
// circle membership, poster bonus and notices. Consequence measured: the claim write returns its
// rows and a write that matched none returns null before claimSeriesSiblings.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/events/event-drafts.ts', 'utf8')
const body = src.slice(src.indexOf('export async function claimEvent('))
const fail = []
const write = body.slice(body.indexOf(".update({\n      host_id: claimerProfileId"), body.indexOf('claimSeriesSiblings('))
if (!/\.is\('host_id', null\)\s*\n\s*\.is\('claimed_at', null\)\s*\n\s*\.select\('id'\)/.test(write)) fail.push('the claim write does not return the rows it changed')
if (!/if \(!Array\.isArray\(won\) \|\| won\.length === 0\) return null/.test(write)) fail.push('a claim write that matched no row still runs the side effects')
if (fail.length) {
  console.error('SEC-067 FAIL:\n  ' + fail.join('\n  '))
  process.exit(1)
}
console.log('SEC-067 ok')
