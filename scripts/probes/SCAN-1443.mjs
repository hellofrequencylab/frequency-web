#!/usr/bin/env node
// SCAN-1443: the admin console lists every platform switch and configuration page in ONE Settings group
// under Platform (owner 2026-12-01, decision card "Settings group inside Platform"). Fails when a settings
// page is listed outside that group again, when the group is missing one, or when an eighth section appears.
import { readFileSync } from 'node:fs'

const src = readFileSync('lib/nav/studio.ts', 'utf8')
const specs = src.slice(src.indexOf('export const ADMIN_NAV_SPECS'), src.indexOf('export function adminNavLeafGate'))
const fails = []

const sections = [...specs.matchAll(/^\s{2}\{ href: '[^']+', label: '([^']+)'|^\s{4}(?:\/\/.*\n\s{4})*href: '[^']+', label: '([^']+)'/gm)].map((m) => m[1] ?? m[2])
if (sections.length !== 7) fails.push(`the console has ${sections.length} sections (${sections.join(', ')}), want 7`)

const groups = [...specs.matchAll(/\{ heading: '([^']+)', leaves: \[(.*)\] \},/g)].map((m) => ({ heading: m[1], leaves: [...m[2].matchAll(/leaf: '([^']+)'/g)].map((l) => l[1]) }))
const settings = groups.filter((g) => g.heading === 'Settings')
if (settings.length !== 1) fails.push(`found ${settings.length} Settings groups, want 1`)
const WANT = ['menu', 'pages', 'page-layout', 'appearance', 'elements', 'roles', 'payments', 'pricing', 'sms', 'connections', 'onboarding-controls', 'vera-ai-controls']
const have = new Set(settings[0]?.leaves ?? [])
for (const id of WANT) {
  if (!have.has(id)) fails.push(`${id} is not in the Settings group`)
  const elsewhere = groups.filter((g) => g.heading !== 'Settings' && g.leaves.includes(id)).map((g) => g.heading)
  if (elsewhere.length) fails.push(`${id} is also listed under ${elsewhere.join(', ')}`)
}
// The group sits in Platform.
const platform = specs.slice(specs.indexOf("label: 'Platform'"))
if (!/heading: 'Settings'/.test(platform)) fails.push('the Settings group is not in the Platform section')

if (fails.length) {
  console.error('SCAN-1443 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('SCAN-1443 ok: one Settings group under Platform, seven sections')
