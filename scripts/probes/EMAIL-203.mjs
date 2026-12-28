// EMAIL-203: Frequency's subscriber series (nurture) open in the root Space's Email app, each email in the one writer.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-203: ${m}`)
  process.exit(1)
}
const seq = read('app/(main)/spaces/[slug]/email/_routes/sequences.tsx')
if (!seq.includes('loadNurtureRows(app.space.id)') || !seq.includes('<NurtureScreen key={view.id}')) fail('the app Sequences do not list or open the subscriber series')
if (!read('lib/spaces/email-nurture.ts').includes('await canEditNurture()')) fail('the series are not gated on marketing access')
const write = read('app/(main)/spaces/[slug]/email/_routes/write.tsx')
if (!write.includes('step="nurture"')) fail('a series email does not open in the writer')
const hook = read('components/frequency/email/use-email-editor.ts')
if (!hook.includes("if (step === 'nurture') return { save: saveNurtureStepDesign")) fail('the writer has no series mode')
const acts = read('lib/nurture/design-actions.ts')
for (const f of ['saveNurtureStepDesign', 'checkNurtureStepDesign', 'sendNurtureStepTest']) if (!acts.includes(`export async function ${f}`)) fail(`missing ${f}`)
if (!read('app/(main)/admin/marketing/nurture/page.tsx').includes('if (appSlug) redirect(`/spaces/${appSlug}/email/sequences`)')) fail('the old nurture page still opens with the app on')
console.log('EMAIL-203: subscriber series live in the Email app')
