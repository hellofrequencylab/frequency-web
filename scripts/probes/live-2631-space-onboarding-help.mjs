// LIVE-2631: a new Space owner can read how to bring on a team, use Today, send an email campaign, and work
// deals and the shared inbox. Passes when the three host articles are published, People & Messages covers Deals,
// Conversations and Lead capture, and the Members page no longer says invite email has not shipped.
// Fails on 2026-11-30 main.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const need = {
  'content/help/spaces/invite-your-team.md': ['Invite by email', 'Pending invites', 'Moderator'],
  'content/help/spaces/today.md': ['**Decide**', 'Add to-do', '**Everyone**'],
  'content/help/spaces/email-campaigns.md': ['Turn on email', 'Send now', 'Schedule'],
  'content/help/spaces/community-resonance.md': ['Add a deal', '**Conversations**', '**Lead capture**'],
}
for (const [file, words] of Object.entries(need)) {
  if (!existsSync(file)) { bad.push(`${file} missing`); continue }
  const src = readFileSync(file, 'utf8')
  if (!/^status: published$/m.test(src)) bad.push(`${file} not published`)
  for (const w of words) if (!src.includes(w)) bad.push(`${file} lacks "${w}"`)
}
if (readFileSync('app/(main)/spaces/[slug]/settings/members/page.tsx', 'utf8').includes('until email delivery ships')) {
  bad.push('Members page still says invite email has not shipped')
}
if (bad.length) {
  console.error('LIVE-2631: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-2631: the onboarding help for team, Today, email and deals is published')
