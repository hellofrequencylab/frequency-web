#!/usr/bin/env node
// SEC-068: a business seeder re-apply never rewrites a Space its owner claimed while the re-apply ran.
// Aikido AI code audit 2026-12-28 (split from SEC-061): materializeBusiness checked isSpaceClaimed once,
// then updated identity, preferences, availability, FAQs and events, so a claim landing after the check
// was overwritten. Consequence measured: the identity write is compare-and-set on claimed_at IS NULL and
// stops the re-apply when it matched nothing, and a fresh claim check runs before every later step.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/importer/materialize.ts', 'utf8')
const fail = []
const ident = src.slice(src.indexOf('async function updateSpaceIdentity('))
if (!/\.update\(patch\)\.eq\('id', spaceId\)\.is\('claimed_at', null\)\.select\('id'\)/.test(ident.slice(0, 2500))) {
  fail.push('the identity re-apply write is not compare-and-set on an unclaimed Space')
}
if (!/if \(!\(await updateSpaceIdentity\(/.test(src)) fail.push('a refused identity write does not stop the re-apply')
const body = src.slice(src.indexOf('export async function materializeBusiness('), src.indexOf('async function provisionSpace('))
for (const step of ['writeProfileDataAndLayout(', 'seedAvailability(', 'seedFaqs(', 'seedEvents(']) {
  const at = body.indexOf(`await ${step}`)
  const guard = body.lastIndexOf('if (await claimedSince()) return claimedError', at)
  const prev = ['writeProfileDataAndLayout(', 'seedAvailability(', 'seedFaqs(', 'seedEvents(']
    .map((s) => body.indexOf(`await ${s}`)).filter((i) => i >= 0 && i < at)
  if (at < 0 || guard < 0 || prev.some((i) => i > guard)) fail.push(`no fresh claim check right before ${step.slice(0, -1)}`)
}
if (fail.length) {
  console.error('SEC-068 FAIL:\n  ' + fail.join('\n  '))
  process.exit(1)
}
console.log('SEC-068 ok')
