import 'server-only'

// A DESIGNED SPACE EMAIL, COMPILED WITH NO ONE WATCHING (EMAIL-193). A Space email written in the editor keeps its
// words in blocks (`campaigns.block_json`) and an empty plain body. Send now compiles it in the owner's session
// (sendSpaceEmailDraft); a scheduled one is sent later by the scheduled-send cron, which before this only knew the
// plain body and so could not send a designed email at all. This is the one compile both read: live cards refreshed
// from their rows, the Space's look and brand, and the per-recipient unsubscribe placeholder the send seam fills.

import { compileEmailDoc, type EmailBrand } from '@/lib/email-studio/shell'
import { parseEmailRenderLayout, type EmailRenderLayout } from '@/lib/email-studio/render-layout'
import { resolveDataBlockRefs } from '@/lib/email-studio/data-blocks'
import { SPACE_UNSUBSCRIBE_PLACEHOLDER } from '@/lib/spaces/email'
import type { CampaignLook } from '@/lib/spaces/campaign-look'

/** The stored blocks, or null when there are none (an older plain email, or an empty one). */
export function blockLayoutOf(raw: unknown): EmailRenderLayout | null {
  if (raw === null || raw === undefined) return null
  const layout = parseEmailRenderLayout(raw)
  return layout && Array.isArray(layout.rows) && layout.rows.length > 0 ? layout : null
}

/** The send-ready subject and HTML for a designed email, or null when it compiles to nothing. Never throws. */
export async function compileBlockCampaign(input: {
  blockJson: unknown
  subject: string
  preheader: string
  brand?: EmailBrand
  sentWithFrequency?: boolean
  look: CampaignLook
}): Promise<{ subject: string; html: string } | null> {
  const layout = blockLayoutOf(input.blockJson)
  if (!layout) return null
  try {
    const compiled = compileEmailDoc(
      { layout: await resolveDataBlockRefs(layout), subject: input.subject, preheader: input.preheader },
      {
        ...(input.brand ? { colors: input.brand.colors, brand: input.brand } : {}),
        unsubscribeUrl: SPACE_UNSUBSCRIBE_PLACEHOLDER,
        sentWithFrequency: input.sentWithFrequency,
        plain: input.look === 'plain',
      },
    )
    return compiled.html.trim() ? { subject: compiled.subject || input.subject, html: compiled.html } : null
  } catch {
    return null
  }
}

/** EMAIL-202: a designed SEQUENCE email (space_drip_steps.block_json), compiled for the runner. Returns the text the
 *  email check reads as well as the HTML, because a designed step has no plain body that matches what goes out.
 *  Null when there are no blocks or it compiles to nothing, so the runner falls back to the plain body. Never throws. */
export async function compileBlockStep(input: {
  blockJson: unknown
  subject: string
  preheader: string
  brand?: EmailBrand
}): Promise<{ html: string; text: string } | null> {
  const layout = blockLayoutOf(input.blockJson)
  if (!layout) return null
  try {
    const compiled = compileEmailDoc(
      { layout: await resolveDataBlockRefs(layout), subject: input.subject, preheader: input.preheader },
      { ...(input.brand ? { colors: input.brand.colors, brand: input.brand } : {}), unsubscribeUrl: SPACE_UNSUBSCRIBE_PLACEHOLDER },
    )
    return compiled.html.trim() ? { html: compiled.html, text: compiled.text } : null
  } catch {
    return null
  }
}
