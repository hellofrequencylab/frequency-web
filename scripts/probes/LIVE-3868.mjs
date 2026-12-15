#!/usr/bin/env node
// LIVE-3868 (owner 2026-12-14: "Make sure the space page reflects the site"). Pins the consequence: the Space setup's Offerings step
// edits each service's menu group, price type (set, from, free, ask) and length, and saves them, so a Space's services can read as
// the grouped menu its website shows. Before, only title, blurb and price could be set anywhere in the app.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const p = 'app/(main)/spaces/[slug]/setup/space-setup-spark.tsx'
const src = existsSync(p) ? readFileSync(p, 'utf8') : ''
if (!src.includes('label="Group"')) bad.push('a service has no group field')
if (!src.includes('setup-offering-${r.key}-model')) bad.push('a service has no price type')
if (!src.includes('setup-offering-${r.key}-length')) bad.push('a service has no length')
if (!src.includes('next.group = r.data.group.trim()') || !src.includes('next.durationMinutes = minutes')) bad.push('the group and length are not saved')

if (bad.length) {
  console.error(`LIVE-3868 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3868 ok: a Space service can be grouped, priced from and timed in setup')
