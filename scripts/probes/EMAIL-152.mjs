// EMAIL-152 (ADR-2044): "Tell Vera what you want to send" on Email Home. Fails when the box is missing, when the
// action does not gate on the switch and Space editing, when Vera is not budget and rate gated, or when the
// result is sent instead of saved as a draft.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const action = read('lib/spaces/email-ask-actions.ts')
const vera = read('lib/ai/email-ask.ts')
const home = read('components/spaces/email/email-home.tsx')
const bad = []
if (!/<VeraAskBox spaceId=\{spaceId\} slug=\{slug\} \/>/.test(home)) bad.push('Home has no Vera box')
if (!/envFlag\('EMAIL_VERA_COMPOSE_ENABLED'\)/.test(action) || !/caps\.canEditProfile/.test(action)) bad.push('the action is not gated')
if (!/createSpaceCampaign\(/.test(action) || /sendSpaceCampaign|scheduleSpaceCampaign/.test(action)) bad.push('the draft is not saved as a draft')
if (!/featureOverBudget\(FEATURE, actor\.spaceId\)/.test(vera) || !/aiRateLimited\(FEATURE, actor\.profileId\)/.test(vera)) bad.push('Vera is not budget and rate gated')
if (!/'email-ask': 1,/.test(read('lib/ai/budget.ts'))) bad.push('no budget key')
if (!read('lib/ai/email-ask-core.test.ts').includes('EMAIL-152')) bad.push('the EMAIL-152 test is missing')
if (!existsSync('docs/ledger/adr/ADR-2044.md') && !/ADR-2044/.test(read('docs/DECISIONS.md'))) bad.push('no ADR-2044')
if (bad.length) {
  console.error('EMAIL-152: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-152: Vera drafts an email from one sentence on Email Home; the owner edits and sends')
