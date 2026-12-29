'use server'

// A FREQUENCY SUBSCRIBER SERIES EMAIL IN THE EMAIL APP WRITER (EMAIL-203). The persona and /subscribe series
// (nurture_steps) are Frequency's own emails, so they open in the root Space's Email app, in the same writer every
// Space email uses. These are the writer's three calls for one of those steps: save the design, run the checks, send a
// test to yourself. Gated like every nurture write (staff, or a teammate with marketing write access). The nurture
// runner (lib/nurture/runner.ts) already sends a designed step from block_json; nothing about who gets it, consent,
// the unsubscribe or the schedule changes here.

import { getCachedUser } from '@/lib/auth'
import { canEditNurture } from '@/lib/nurture/access'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { getNurtureStepRow, writeNurtureStepDesign } from '@/lib/nurture/store'
import { prepareEmailLayoutWrite } from '@/lib/email-studio/layout-write'
import { parseEmailRenderLayout } from '@/lib/email-studio/render-layout'
import { compileEmailDoc } from '@/lib/email-studio/shell'
import { applyMergeTags } from '@/lib/email-studio/render'
import { checkOutgoingEmail } from '@/lib/email-studio/send-check'
import { MERGE_TAG_VARIABLES, MERGE_TAG_DEFAULT_FALLBACKS } from '@/lib/email-studio/types'
import { starterRows, type EntityLayout } from '@/lib/entity-blocks/layout'
import { NODE_LAYOUT_WRITE_ERROR } from '@/lib/entity-blocks/legacy-write-guard'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
import { enqueueEmail } from '@/lib/email'
import { SITE_URL } from '@/lib/site'

const marketer = canEditNurture

function starter(): EntityLayout {
  return { rows: starterRows('email', 'basic') }
}

function compile(step: { subject: string; blockJson: unknown }, unsubscribeUrl?: string) {
  const layout = parseEmailRenderLayout(step.blockJson) ?? starter()
  return compileEmailDoc({ layout, subject: step.subject, preheader: '' }, unsubscribeUrl ? { unsubscribeUrl } : {})
}

const exampleVars = () => Object.fromEntries(MERGE_TAG_VARIABLES.map((v) => [v.token, v.example]))

/** Save the writer's blocks and subject onto a series step (the preheader has no column here and is ignored). The
 *  design's plain words are kept as the step body, so a fallback reads what the design says. `_spaceId` keeps the
 *  writer's call shape. */
export async function saveNurtureStepDesign(
  _spaceId: string,
  stepId: string,
  patch: { layout?: BuilderLayout | EntityLayout | NodeLayout; subject?: string; preheader?: string },
): Promise<{ error?: string }> {
  if (!(await marketer())) return { error: 'Marketing access required.' }
  const step = await getNurtureStepRow(stepId)
  if (!step) return { error: 'That email no longer exists.' }
  let blockJson: unknown
  let body: string | undefined
  if (patch.layout) {
    const write = await prepareEmailLayoutWrite(patch.layout, step.blockJson, starter)
    if ('error' in write) return { error: NODE_LAYOUT_WRITE_ERROR }
    blockJson = write.layout
    try {
      body = compile({ subject: patch.subject ?? step.subject, blockJson }).text
    } catch {
      // The words are a convenience copy; the blocks still save.
    }
  }
  const saved = await writeNurtureStepDesign(stepId, { subject: patch.subject, body, blockJson })
  return saved ? {} : { error: 'Could not save this email. Try again.' }
}

/** The writer's live checks for a series step: the email check on the compiled words. Null when it cannot be read. */
export async function checkNurtureStepDesign(_spaceId: string, stepId: string): Promise<{ fix: string[]; look: string[]; kb: number } | null> {
  if (!(await marketer())) return null
  const step = await getNurtureStepRow(stepId)
  if (!step) return null
  try {
    const compiled = compile(step, `${SITE_URL}/unsubscribe`)
    const result = checkOutgoingEmail({ kind: 'campaign', subject: step.subject, body: compiled.text, footerAddedLater: true })
    return {
      fix: result.blocks.map((b) => b.detail),
      look: result.warnings.map((w) => w.detail),
      kb: Math.max(1, Math.round(new TextEncoder().encode(compiled.html).length / 1024)),
    }
  } catch {
    return null
  }
}

/** One copy of a series step to the signed-in teammate's own address, filled with example values. */
export async function sendNurtureStepTest(_spaceId: string, stepId: string): Promise<ActionResult<{ to: string }>> {
  if (!(await marketer())) return fail('Marketing access required.')
  const user = await getCachedUser()
  const to = user?.email ?? ''
  if (!to) return fail('Your account has no email address to send a test to.')
  const step = await getNurtureStepRow(stepId)
  if (!step) return fail('That email no longer exists.')
  let compiled: ReturnType<typeof compile>
  try {
    compiled = compile(step)
  } catch {
    return fail('Add some content before sending a test.')
  }
  if (!compiled.html.trim()) return fail('Add some content before sending a test.')
  const vars = exampleVars()
  const fallbacks = MERGE_TAG_DEFAULT_FALLBACKS
  try {
    await enqueueEmail({
      to,
      subject: `[Test] ${applyMergeTags(step.subject || 'Your email', vars, { fallbacks, escape: false })}`,
      html: applyMergeTags(compiled.html, vars, { fallbacks }),
      text: applyMergeTags(compiled.text, vars, { fallbacks, escape: false }),
    })
  } catch {
    return fail('Could not send the test email. Try again.')
  }
  return ok({ to })
}
