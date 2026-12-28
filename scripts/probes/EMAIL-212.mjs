#!/usr/bin/env node
// EMAIL-212: the old member composers are gone. Every door that once opened them (CRM Message member, the Space
// member Message button, the welcome glow) now opens the Email app writer (EMAIL-210, LIVE-4959, LIVE-4960), so the
// popup composers had no screen left. Checks: (1) both composer components are deleted and nothing imports them,
// (2) the welcome glow still records and sends through the gated 1:1 send (LIVE-2340's consequences), (3) the
// shared saved-sections read still never redirects and no Space surface reaches it (LIVE-2523's consequences).
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

for (const f of ['components/admin/crm/member-composer.tsx', 'modules/crm/components/space-member-composer.tsx']) {
  if (existsSync(f)) bad.push(`${f} still exists`)
}
const walk = (d, out = []) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p)
  }
  return out
}
for (const f of ['app', 'components', 'lib', 'modules'].flatMap((d) => walk(d))) {
  const t = code(read(f))
  if (/from ['"][^'"]*\/(space-)?member-composer['"]/.test(t) || /\bSpaceMemberComposer\b|<MemberComposer\b/.test(t)) bad.push(`${f} still reaches an old member composer`)
}

const io = read('lib/crm/welcome-io.ts')
if (!/from\('lifecycle_send_log'\)[\s\S]*\.insert\(/.test(io)) bad.push('a welcome is not recorded in the sent-email ledger')
if (!/welcomeDedupeKey\(/.test(io)) bad.push('a welcome is not keyed one per member')
const summaries = read('app/(main)/admin/crm/member-summaries.ts')
if (!/welcomePending: welcomePending\.has\(r\.profileId\)/.test(summaries)) bad.push('the CRM roster does not flag members who need a welcome')
const actions = read('components/admin/crm/welcome-actions.ts')
const send = actions.slice(actions.indexOf('export async function sendWelcomeAction('))
if (!/sendMemberMessageAction\(campaignId, \[`profile:\$\{profileId\}`\]\)/.test(send)) bad.push('the welcome send is not pinned to one member through the gated 1:1 send')
if (!/recordWelcome\(/.test(send)) bad.push('a sent welcome is not recorded')
if (!/approverGate\(\)/.test(send)) bad.push('the welcome send is not approver-gated')

const saved = code(read('lib/email-studio/saved-sections-actions.ts'))
if (/requireAdmin|redirect\(|notFound\(/.test(saved)) bad.push('saved-sections-actions.ts can redirect a caller')
for (const f of ['components/spaces/marketing/space-email-compose-popup.tsx', 'components/spaces/marketing/space-email-workspace.tsx']) {
  if (/SHARED_SAVED_LIBRARY|listSavedSections/.test(code(read(f)))) bad.push(`${f} reaches the staff-only saved library`)
}

if (bad.length) {
  console.error(`EMAIL-212 FAILED:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('EMAIL-212 ok: the old member composers are gone; welcome and saved-section safety still hold')
