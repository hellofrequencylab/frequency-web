// LIVE-2840: a Deal's first email starts from an approved outreach template (owner ask 2026-12-02: "meaningful
// templated emails, inviting them into Frequency ... and the creator beta"). Fails on the tree before: there
// were no templates, and Vera wrote every first note from scratch. Checks the consequences: one template per
// way we find people plus a follow-up, all naming the Creator Beta and the 10-minute call; the composer offers
// "Start from"; Vera's prompt carries the template; Send refuses while the personal line is still a marker.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []

const t = read('lib/crm/deal-email-templates.ts')
for (const id of ['found_event', 'come_host', 'venue', 'business_card', 'follow_up']) {
  if (!new RegExp(`id: '${id}'`).test(t)) bad.push(`no ${id} outreach template`)
}
if (!/OUTREACH_BETA_NAME = 'Creator Beta'/.test(t)) bad.push('templates do not name the Creator Beta')
if ((t.match(/10 minutes|10-minute/g) ?? []).length < 5) bad.push('not every template asks for 10 minutes')
// LIVE-2980 (owner 2026-12-02): ids follow the kind of lead now, and Vera's call goes through the checks.
if (/[—–]/.test(t.replace(/^\s*\/\/.*$/gm, ''))) bad.push('a template carries an em dash')

const dir = 'app/(main)/spaces/[slug]/settings/calendar/'
const composer = read(dir + 'deal-email-composer.tsx')
if (!/Start from/.test(composer) || !/startDealEmailFromTemplate\(/.test(composer)) bad.push('the composer has no "Start from" template pick')
if (!/disabled=\{busy \|\| unfilled/.test(composer)) bad.push('Send is not held while the personal line is a marker')

const actions = read(dir + 'deal-email-actions.ts')
if (!/template: f \? \{ \.\.\.f\.filled/.test(actions)) bad.push('Vera is not handed the outreach template')
if (!/hasUnfilledTemplate\(subject\)/.test(actions)) bad.push('the server sends an email that still has the template marker')

if (!/Base template \(personalise it/.test(read('lib/ai/deal-email-core.ts'))) bad.push('the Vera prompt has no base template')
if (!existsSync('lib/crm/deal-email-templates.test.ts')) bad.push('the templates have no test')

if (bad.length) {
  console.error(bad.map((b) => `✗ ${b}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-2840: Deal emails start from the Creator Beta outreach templates')
