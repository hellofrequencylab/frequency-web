// EMAIL-202: a sequence email can be designed in the Email app writer, and the runner sends the design.
import { readFileSync, existsSync, readdirSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-202: ${m}`)
  process.exit(1)
}
const mig = readdirSync('supabase/migrations').find((f) => f.endsWith('_space_drip_step_design.sql'))
if (!mig || !/add column if not exists block_json jsonb/.test(read(`supabase/migrations/${mig}`))) fail('no space_drip_steps.block_json migration')
const runner = read('lib/spaces/drip-runner.ts')
if (!runner.includes('compileBlockStep({ blockJson: step.block_json') || !runner.includes('fillDripMergeFieldsHtml(designed.html, merge)')) fail('the runner does not send a designed step')
if (!runner.includes('fillDripMergeFields(designed.text, merge)')) fail('the email check does not read a designed step')
if (!read('lib/spaces/drip-merge.ts').includes('export function fillDripMergeFieldsHtml')) fail('no escaped HTML merge fill')
const acts = read('lib/spaces/sequence-step-design-actions.ts')
for (const f of ['saveSequenceStepDesign', 'checkSequenceStepDesign', 'sendSequenceStepDesignTest']) if (!acts.includes(`export async function ${f}`)) fail(`missing ${f}`)
if (!read('components/frequency/email/use-email-editor.ts').includes('actionsFor(step)')) fail('the writer has no step mode')
const ed = read('components/frequency/email/editor.tsx')
if (!ed.includes('{review && !ed.readOnly && !ed.step && (') || !ed.includes('{!ed.step && lookSeg}')) fail('a step still shows Review and send or the look')
if (!read('app/(main)/spaces/[slug]/email/[...path]/page.tsx').includes('<EmailStepWrite slug={slug} sequenceId={id} stepId={stepId} />')) fail('no step writer address')
if (!read('components/frequency/email/sequence.tsx').includes('emailStepWriteHref(slug, sequence.id, step.id)')) fail('no Open in the editor on a sequence step')
console.log('EMAIL-202: sequence emails design in the writer and send as designed')
