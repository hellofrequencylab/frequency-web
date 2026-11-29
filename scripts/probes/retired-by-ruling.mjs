#!/usr/bin/env node
// Probe for rows the owner closed as retired on 2026-11-29 (ADR-1984).
// Usage: node scripts/probes/retired-by-ruling.mjs <ROW-ID>
// Passes while the ruling that retired the row is still on record AND the
// retired thing is still absent from the code, so a regression reopens it.
import { readFileSync } from 'node:fs'
import { loadDecisions } from '../lib/ledger.mjs'

const id = process.argv[2]
const fail = (m) => { console.error(`${id}: ${m}`); process.exit(1) }
const read = (p) => { try { return readFileSync(p, 'utf8') } catch { fail(`cannot read ${p}`) } }
const decisions = String(await loadDecisions())
const adr = (n) => {
  if (!new RegExp(`^#+ ADR-${n}:`, 'm').test(decisions)) fail(`ADR-${n}, the ruling that retired this row, is not on record`)
}
if (!new RegExp('^#+ ADR-1984:', 'm').test(decisions)) fail('ADR-1984, the 2026-11-29 close-as-retired ruling, is not on record')

const funnel = () => read('lib/marketing/funnel-config.ts')
const noCommunityBuildersDoor = () => {
  if (/slug:\s*['"]community-builders['"]/.test(funnel())) fail('the retired /for/community-builders door is back')
}

const checks = {
  // The $12 operator seat: retired by ADR-1810, seats included per tier.
  'LIVE-229': () => {
    adr(1810)
    const s = read('lib/billing/pricing-keys.ts')
    const i = s.indexOf('= [', s.indexOf('const RETIRED_CATALOG_ITEM_KEYS'))
    if (i < 0 || !s.slice(i, s.indexOf(']', i)).includes("'operator_seat'")) fail('operator_seat is no longer on the retired catalog list')
  },
  // The five original /for doors (incl. community-builders): ADR-1863 moved launch to the six doors.
  'LIVE-911': () => { adr(1863); noCommunityBuildersDoor() },
  'LIVE-255': () => { adr(1863); noCommunityBuildersDoor() },
  'LIVE-797': () => {
    adr(1863)
    if (/slug:\s*['"]teachers['"]/.test(funnel())) fail('a /for/teachers door was added back after ADR-1863 retired it')
  },
  'LIVE-106': () => {
    adr(1863)
    for (const f of ['components/layout/marketing-header.tsx', 'lib/nav/registry.ts']) {
      if (/['"]\/for\/community-builders['"]/.test(read(f))) fail(`${f} links the retired /for/community-builders door`)
    }
  },
  // LinkedIn and Facebook brand pages: dropped for launch by ADR-1957.
  'OWN-101': () => {
    adr(1957)
    const site = read('lib/site.ts')
    const i = site.indexOf('SOCIAL_PROFILES')
    const block = site.slice(i, site.indexOf('];', i))
    if (['linkedin.com', 'facebook.com'].some((host) => block.includes(host))) fail('SOCIAL_PROFILES lists LinkedIn or Facebook, which ADR-1957 dropped')
  },
}

if (!checks[id]) fail(`unknown row; expected one of ${Object.keys(checks).join(', ')}`)
checks[id]()
console.log(`${id}: retired by ruling, still absent`)
