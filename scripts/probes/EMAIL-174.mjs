// EMAIL-174: every email designer door can open the redesigned designer (screens D3 to D5): the email as a mail with
// its envelope inside, Checks and Design beside it, one add menu; and a designed draft opens by id from Emails.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const view = read('components/admin/email-studio/designer/email-designer.tsx')
if (!/export function EmailDesignerView/.test(view)) bad.push('no designer view')
if (!/data-email-envelope/.test(view) || !/aria-label="Preview line"/.test(view)) bad.push('the envelope is not inside the mail')
if (!/value: 'checks', label: 'Checks'/.test(view) || !/value: 'design', label: 'Design'/.test(view)) bad.push('no Checks and Design panel')
if (!/Arrows to move, Enter to add, Esc to close/.test(view)) bad.push('no add menu')
if (!/Review and send/.test(view)) bad.push('no Review and send in the header')
const pane = read('components/admin/email-studio/editor-pane.tsx')
if (!/campaign\.designer === 'v3'/.test(pane)) bad.push('the editor pane never opens the designer')
if (!/EMAIL_DESIGNER_V3_ENABLED/.test(read('lib/email-studio/designer-flag.ts'))) bad.push('no switch')
if (!/designerVersion\(\)/.test(read('lib/spaces/email-drafts.ts')) || !/designerVersion\(\)/.test(read('app/(main)/admin/email-studio/actions.ts'))) bad.push('a loader does not follow the switch')
if (!/marketing\?open=\$\{editing\.id\}/.test(read('app/(main)/spaces/[slug]/settings/email/email-body.tsx'))) bad.push('a designed draft does not open by id')
if (!/initialId \?\? initialCampaigns\[0\]/.test(read('components/admin/email-studio/workspace.tsx'))) bad.push('the workspace ignores the id')
if (bad.length) {
  console.error('EMAIL-174: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-174: the redesigned designer is wired on every door')
