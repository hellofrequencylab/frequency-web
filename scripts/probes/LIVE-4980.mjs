#!/usr/bin/env node
// LIVE-4980: the Space menu leads with your people (owner 2026-12-29, card "A. Your people block under Home").
// Email, Messages and Contacts are the first rows under Home; QR codes, Your reach and Collective listings have a
// Reach row; no row is called People & Messages or Marketing; the phone bar carries Email; the Email app's rail
// uses the same names. Fails when Email is not the row right after Home, when the old names come back, or when
// the reach pages lose their row.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const bad = []
const nav = read('components/frequency/admin/space-console.tsx')
const order = nav.match(/return \[\s*today,\s*tab\.get\('dashboard'\)!,\s*email,\s*messages,\s*contacts,/)
if (!order) bad.push('the Space menu does not list Email, Messages and Contacts right after Today and Home')
if (!/key: 'email',\s*label: 'Email',\s*href: `\$\{base\}\/email`/.test(nav)) bad.push('the Email row does not open the Email app')
if (!/phone: \{ label: 'Email', slot: 2 \}/.test(nav)) bad.push('Email is not on the phone bar')
if (!/key: 'reach',\s*label: 'Reach',\s*href: `\$\{base\}\/settings\/qr`/.test(nav) || !/settings\/reach`, `\$\{base\}\/settings\/cross-listing`/.test(nav)) bad.push('QR codes, Your reach and Collective listings have no Reach row')
if (/row\('marketing'/.test(nav)) bad.push('the Space menu still has a Marketing row')
const hub = read('lib/admin/modules/space-hub.ts')
if (/label: 'People & Messages'|resonance: 'People & Messages'/.test(hub)) bad.push('the Space tab is still called People & Messages')
if (!/key: 'resonance', label: 'Contacts'/.test(hub)) bad.push('the Space people tab is not called Contacts')
if (/resonance: 'People & Messages'|marketing: 'Marketing'/.test(read('lib/spaces/console-back.ts'))) bad.push('back links still name the old tabs')
const rail = read('components/frequency/email/frame.tsx')
for (const label of ['Home', 'Email', 'Messages', 'Contacts', 'Calendar', 'Money']) {
  if (!rail.includes(`label: '${label}'`)) bad.push(`the Email app rail has no ${label}`)
}
if (/label: 'Overview'|label: 'Conversations'|label: 'Events'/.test(rail)) bad.push('the Email app rail still uses the old names')

if (bad.length) {
  console.error('LIVE-4980 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4980 ok: Email, Messages and Contacts lead the Space menu, Reach has a row, one name per place')
