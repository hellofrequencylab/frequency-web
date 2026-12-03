import 'server-only'

// TRACKED LINKS FOR PERSONAL STEPS (LIVE-3040, owner 2026-12-03: "Are all of those fully wrapped with tracking
// tags? I want full analysis and adjustments based on engagement."). Every link a personal step fills ({{claim_link}},
// {{call_link}}) goes out as a /q short link whose target carries the sequence, step and link tags. /q logs each
// click and sets the first-touch cookie, so a booking or a claim reads back to the step that earned it. Only links
// the step's text actually uses are minted. Fail-safe: outreachShortLink falls back to the plain page.

import { outreachShortLink } from '@/lib/crm/outreach-short-link'
import {
  DRIP_LINK_FIELDS,
  dripLinkSourceTag,
  dripLinkTitle,
  dripTrackedTarget,
  type DripMergeValues,
} from '@/lib/spaces/drip-merge'

export async function withTrackedDripLinks(
  values: DripMergeValues,
  opts: { text: string; sequenceId: string; enrollmentId: string; stepOrder: number; createdBy?: string | null },
): Promise<DripMergeValues> {
  const out = { ...values }
  for (const field of DRIP_LINK_FIELDS) {
    const url = values[field]
    if (!url || !new RegExp(`\\{\\{\\s*${field}\\s*\\}\\}`).test(opts.text)) continue
    out[field] = await outreachShortLink(dripTrackedTarget(url, { sequenceId: opts.sequenceId, stepOrder: opts.stepOrder, field }), {
      title: dripLinkTitle({ enrollmentId: opts.enrollmentId, stepOrder: opts.stepOrder, field }),
      sourceTag: dripLinkSourceTag(opts.sequenceId),
      createdBy: opts.createdBy ?? null,
    })
  }
  return out
}
