#!/usr/bin/env node
// EMAIL-213: the old Space marketing designer, its dashboard and send panels, and both compose popups are gone.
// After EMAIL-211 the Marketing page and tab open the Email app, so nothing drew them. Checks: (1) the files are
// deleted and nothing imports them, (2) the app's Review still says why Send is off when nobody can get the email
// (LIVE-2316's consequence), (3) a saved draft still loads the audience it was saved with (LIVE-3054's).
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const GONE = [
  'components/spaces/marketing/space-email-workspace.tsx',
  'components/spaces/marketing/space-marketing-dashboard.tsx',
  'components/spaces/marketing/space-marketing-workspace.tsx',
  'components/spaces/marketing/space-email-compose-popup.tsx',
  'components/spaces/marketing/space-send-panel.tsx',
  'components/spaces/marketing/space-send-to-people.tsx',
  'components/admin/crm/marketing-compose-popup.tsx',
]
for (const f of GONE) if (existsSync(f)) bad.push(`${f} still exists`)
const names = GONE.map((f) => f.split('/').pop().replace('.tsx', ''))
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
  for (const n of names) if (new RegExp(`from ['"][^'"]*/${n}['"]`).test(t)) bad.push(`${f} still imports ${n}`)
}

const review = read('components/frequency/email/review.tsx')
if (!/const nobody = counted === 0/.test(review) || !/disabled = [^\n]*\bnobody\b/.test(review)) bad.push('Review does not turn Send off when nobody can get the email')
if (!/reviewFootnote\(\{[^}]*\bnobody\b/.test(review)) bad.push('Review does not say why Send is off')
const core = read('lib/spaces/email-review-core.ts')
if (!/export function reviewFootnote\([^)]*nobody: boolean/.test(core)) bad.push('the Review footnote has no line for an empty audience')

const actions = read('app/(main)/admin/email-studio/actions.ts')
if (!/segment: data\.segment/.test(actions)) bad.push('a saved draft no longer loads the audience it was saved with')

// SCAN-1221's consequence: the 1:1 send is offered in the UI (the app writer sends a picked list as conversations;
// the roster's Email selected opens it). LIVE-2608's: the Space Funnels view never sends an owner to the admin.
const writer = read('lib/spaces/email-editor-actions.ts')
if (!/sendSpaceEmailDraftAsConversations\(/.test(writer)) bad.push('the app writer no longer sends a picked list as 1:1 conversations')
if (!/startSpacePickedEmailInApp/.test(read('modules/crm/components/space-contacts-list.tsx'))) bad.push('the people list no longer offers Email selected')
if (read('components/admin/messaging/messaging-console.tsx').split('/admin/marketing/messaging/new').length !== 2) bad.push('the messaging console links a Space owner to the platform admin more than once')

if (bad.length) {
  console.error(`EMAIL-213 FAILED:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('EMAIL-213 ok: the old marketing designer and popups are gone; Review still explains an empty audience')
