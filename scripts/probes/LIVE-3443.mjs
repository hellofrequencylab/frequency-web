#!/usr/bin/env node
// LIVE-3443 (owner 2026-12-10 on /admin/crm: "I just messaged Sandra. That should turn off her Say Hi function. Also, I need
// to be able to click a link to get to a user's profile"). Consequences: a sent direct message (a `profiles:<id>` campaign)
// clears the personal-welcome glow, the send refreshes the roster, and the CRM pane and rows link the name and photo to
// the member's profile.
import { readFileSync } from 'node:fs'

const io = readFileSync('lib/crm/welcome-io.ts', 'utf8')
const send = readFileSync('components/admin/crm/member-composer-actions.ts', 'utf8')
const pane = readFileSync('components/people/member-viewer/crm-member-detail.tsx', 'utf8')
const list = readFileSync('components/people/member-viewer/member-viewer.tsx', 'utf8')
const bad = []
if (!/from\('campaigns'\)[\s\S]{0,120}not\('sent_at', 'is', null\)[\s\S]{0,80}in\('segment'/.test(io)) bad.push('a sent direct message does not count as the welcome')
if (!/revalidatePath\('\/admin\/crm'\)/.test(send)) bad.push('Message Member does not refresh the roster')
if ((pane.match(/href=\{`\/people\/\$\{detail\.handle\}`\}/g) ?? []).length < 2) bad.push('the CRM pane name and photo do not link to the profile')
if (!/router\.push\(profileHrefFor\(member\)\)/.test(list)) bad.push('CRM rows do not open the profile')
if (bad.length) {
  console.error(`LIVE-3443 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3443 ok: a direct message clears Say hi, and names and photos open the profile')
