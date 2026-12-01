#!/usr/bin/env node
// EMAIL-094: a Space owner's daily Vera brief opens that Space's own People & Messages, never the staff-only CRM page.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/ai/vera/owner-brief.ts', 'utf8')
const bad = []
if (!/spaceSlug \? `\$\{BASE_URL\}\/spaces\/\$\{spaceSlug\}\/crm`/.test(src)) bad.push('the Space brief button does not open /spaces/<slug>/crm')
if (/emailButton\('[^']*', `\$\{BASE_URL\}\/admin\/crm\/intelligence`\)/.test(src)) bad.push('the brief button is still hardcoded to the staff-only CRM page')
if (!/\.select\('id, name, slug, owner_profile_id, status'\)/.test(src)) bad.push('the recipient read does not carry the Space slug')
if (!/spaceSlug: recipient\.spaceSlug/.test(src)) bad.push('the send does not pass the Space slug to the brief')
if (bad.length) {
  console.error(bad.join('\n'))
  process.exit(1)
}
console.log('EMAIL-094 owner brief opens the Space console: ok')
