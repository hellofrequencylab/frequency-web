// EMAIL-187 (screen D3): the Space email designer's side panel has a Vera tab. Vera suggests one paragraph, the owner
// puts it in with Use this, nothing saves or sends from Vera, and it sits behind its own switch.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const designer = read('components/admin/email-studio/designer/email-designer.tsx')
const panel = read('components/admin/email-studio/designer/vera-panel.tsx')
const action = read('lib/spaces/email-paragraph-actions.ts')
if (!/value: 'vera' as const, label: 'Vera'/.test(designer) || !/<VeraPanel suggest=\{vera\}/.test(designer)) bad.push('no Vera tab in the designer')
if (!/Use this/.test(panel) || !/Vera suggests/.test(panel) || !/border-dashed/.test(panel)) bad.push('the suggestion is not a dashed card with Use this')
if (!/envFlag\('EMAIL_DESIGNER_VERA_ENABLED'\)/.test(action) || !/caps\.canEditProfile/.test(action)) bad.push('the action is not gated')
if (/createSpaceCampaign|sendSpaceCampaign|updateSpaceCampaign/.test(action)) bad.push('Vera must not save or send')
if (!/'email-paragraph': \d/.test(read('lib/ai/budget.ts'))) bad.push('no daily cap for email-paragraph')
if (!read('lib/ai/email-paragraph-core.test.ts').includes('EMAIL-187')) bad.push('no tested core')
if (!/vera=\{act\.vera\}/.test(read('components/admin/email-studio/workspace.tsx'))) bad.push('the workspace does not pass Vera')
if (!/envFlag\('EMAIL_DESIGNER_VERA_ENABLED'\)/.test(read('app/(main)/spaces/[slug]/marketing/page.tsx'))) bad.push('the Space page does not read the switch')
if (bad.length) {
  console.error('EMAIL-187: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-187: the designer has a Vera tab (D3)')
