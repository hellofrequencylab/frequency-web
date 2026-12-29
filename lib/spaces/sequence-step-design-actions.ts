'use server'

// A DESIGNED SEQUENCE EMAIL (EMAIL-202, canvas D6 "Open in the editor"). The Email app writer edits one sequence step
// the way it edits any Space email: blocks, subject and preview line, save as you type, the live checks and a test to
// yourself. What differs from a campaign: a step has no list of its own (it goes to the people in the sequence, one at
// a time, when the runner reaches them), so there is no Review and send here and no Plain or Theme look (a step wears
// the Space's look). The runner compiles the same blocks (lib/spaces/block-campaign.ts compileBlockStep) and runs the
// same email check on the compiled words, so what the checks say here is what the send would say. Every action is
// editor gated and bound to the Space; the reads and writes live in lib/spaces/automation.ts (the automation tables'
// one admin-client seam).

import { getMyProfileId, getCachedUser } from '@/lib/auth'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { readSequenceStepDesign, writeSequenceStepDesign } from '@/lib/spaces/automation'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { prepareEmailLayoutWrite } from '@/lib/email-studio/layout-write'
import { parseEmailRenderLayout } from '@/lib/email-studio/render-layout'
import { resolveDataBlockRefs } from '@/lib/email-studio/data-blocks'
import { compileEmailDoc } from '@/lib/email-studio/shell'
import { checkOutgoingEmail } from '@/lib/email-studio/send-check'
import { starterRows, type EntityLayout } from '@/lib/entity-blocks/layout'
import { NODE_LAYOUT_WRITE_ERROR } from '@/lib/entity-blocks/legacy-write-guard'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
import type { Json } from '@/lib/database.types'
import { SPACE_UNSUBSCRIBE_PLACEHOLDER } from '@/lib/spaces/email'
import { spaceEmailBrand } from '@/lib/spaces/email-colors'
import { dripMergeValues, fillDripMergeFields, fillDripMergeFieldsHtml } from '@/lib/spaces/drip-merge'
import { enqueueEmail } from '@/lib/email'
import { SITE_URL } from '@/lib/site'
import type { Space } from '@/lib/spaces/types'

function starter(): EntityLayout {
  return { rows: starterRows('email', 'basic') }
}

async function editorSpace(spaceId: string): Promise<Space | null> {
  const profileId = await getMyProfileId()
  if (!profileId) return null
  const space = await getSpaceById(spaceId)
  if (!space) return null
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  return caps.canEditProfile ? space : null
}

/** The example values a test is filled with, so tokens read naturally. */
function exampleValues() {
  return dripMergeValues({
    contactName: null,
    personalLine: 'A line you write for this person.',
    context: { event_name: 'Your next event', service_name: 'Your booking' },
    callLink: SITE_URL,
  })
}

async function compileStep(space: Space, step: { subject: string; preheader: string; blockJson: unknown }, test = false) {
  const layout = parseEmailRenderLayout(step.blockJson) ?? starter()
  const brand = spaceEmailBrand(space)
  return compileEmailDoc(
    { layout: await resolveDataBlockRefs(layout), subject: step.subject, preheader: step.preheader },
    { colors: brand.colors, brand, ...(test ? {} : { unsubscribeUrl: SPACE_UNSUBSCRIBE_PLACEHOLDER }) },
  )
}

/** Save the writer's blocks, subject and preview line onto a step. The design's plain words are kept as the step's
 *  body, so the sequence list and a fallback read what the design says. */
export async function saveSequenceStepDesign(
  spaceId: string,
  stepId: string,
  patch: { layout?: BuilderLayout | EntityLayout | NodeLayout; subject?: string; preheader?: string },
): Promise<{ error?: string }> {
  const space = await editorSpace(spaceId)
  if (!space) return { error: 'You do not have permission to edit this sequence.' }
  const step = await readSequenceStepDesign(spaceId, stepId)
  if (!step) return { error: 'That step no longer exists.' }
  if (step.kind === 'condition') return { error: 'A check step sends nothing to design.' }

  let blockJson: Json | undefined
  let body: string | undefined
  if (patch.layout) {
    const write = await prepareEmailLayoutWrite(patch.layout, step.blockJson, starter)
    if ('error' in write) return { error: NODE_LAYOUT_WRITE_ERROR }
    blockJson = write.layout as unknown as Json
    try {
      const compiled = await compileStep(space, {
        subject: patch.subject ?? step.subject,
        preheader: patch.preheader ?? step.preheader,
        blockJson,
      })
      body = compiled.text
    } catch {
      // The words are a convenience copy; the blocks still save.
    }
  }
  const res = await writeSequenceStepDesign(spaceId, stepId, {
    subject: typeof patch.subject === 'string' && patch.subject.trim() ? patch.subject : undefined,
    preheader: patch.preheader,
    blockJson,
    body,
  })
  return 'error' in res ? { error: res.error } : {}
}

/** The writer's live checks for a step: the same email check the runner runs, on the compiled words. Null when it
 *  cannot be read. */
export async function checkSequenceStepDesign(
  spaceId: string,
  stepId: string,
): Promise<{ fix: string[]; look: string[]; kb: number } | null> {
  const space = await editorSpace(spaceId)
  if (!space) return null
  const step = await readSequenceStepDesign(spaceId, stepId)
  if (!step) return null
  try {
    const compiled = await compileStep(space, step)
    const values = exampleValues()
    const result = checkOutgoingEmail({
      kind: 'campaign',
      subject: fillDripMergeFields(step.subject, values, { inline: true }),
      body: fillDripMergeFields(compiled.text, values),
      footerAddedLater: true,
    })
    return {
      fix: result.blocks.map((b) => b.detail),
      look: result.warnings.map((w) => w.detail),
      kb: Math.max(1, Math.round(new TextEncoder().encode(compiled.html).length / 1024)),
    }
  } catch {
    return null
  }
}

/** Send one copy of a designed step to the signed-in editor's own address, filled with example values. Never sends
 *  to anyone else and never touches the sequence. */
export async function sendSequenceStepDesignTest(spaceId: string, stepId: string): Promise<ActionResult<{ to: string }>> {
  const space = await editorSpace(spaceId)
  if (!space) return fail('You do not have permission to edit this sequence.')
  const user = await getCachedUser()
  const to = user?.email ?? ''
  if (!to) return fail('Your account has no email address to send a test to.')
  const step = await readSequenceStepDesign(spaceId, stepId)
  if (!step) return fail('That step no longer exists.')
  const compiled = await compileStep(space, step, true).catch(() => null)
  if (!compiled || !compiled.html.trim()) return fail('Add some content before sending a test.')
  const values = exampleValues()
  const subject = fillDripMergeFields(step.subject, values, { inline: true }) || 'Your email'
  try {
    await enqueueEmail({
      to,
      subject: `[Test] ${subject}`,
      html: fillDripMergeFieldsHtml(compiled.html, values),
      text: fillDripMergeFields(compiled.text, values),
    })
  } catch {
    return fail('Could not send the test email. Try again.')
  }
  return ok({ to })
}
