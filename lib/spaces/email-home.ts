// EMAIL HOME (EMAIL-150, plan 3.1, screens D1 / P1): what the owner's Email Home shows, read once per visit.
// Every read here is an existing, Space-scoped, fail-safe loader; this module only folds them into the
// four things the screen leads with: what needs you, what is coming up, what your emails brought, and
// Autopilot. The page that renders it is already gated on managing the Space.

import { listCampaignsAwaitingApproval, listSpaceCampaigns } from '@/lib/spaces/campaigns'
import { isPlatformSpace } from '@/lib/spaces/platform-email'
import { approverGate } from '@/lib/outbound/guard'
import { listAwaitingApproval } from '@/lib/spaces/drip-approval'
import { loadSpaceEmailOutcomes } from '@/lib/spaces/email-outcomes'
import { loadAutopilot } from '@/lib/spaces/autopilot-page'
import { listSpaceSequences } from '@/lib/spaces/automation'
import { audienceCount } from '@/lib/spaces/audiences'
import { envFlag } from '@/lib/env/string'
import { listHeldDripEmails } from '@/lib/spaces/drip-held'

const FAILED_WINDOW_MS = 14 * 86_400_000

export interface EmailHome {
  /** True when the Space has never written a campaign: the first-visit view (D1c). */
  firstVisit: boolean
  /** How many people can get a marketing email now. Only read on the first visit. */
  reach: number | null
  /** The newest campaign that failed in the last 14 days (D1b), if any. */
  failed: { id: string; subject: string; reason: string | null } | null
  /** Autopilot emails waiting for the owner's yes. */
  waiting: number
  /** EMAIL-228: sequence emails the email check held back. */
  held: number
  /** EMAIL-218 (D5d): Frequency emails a writer asked this approver to approve (the root Space only). */
  approvals: { id: string; subject: string }[]
  /** Scheduled campaigns, soonest first, at most three. */
  comingUp: { id: string; subject: string; at: string; people: number }[]
  /** EMAIL-177 (D1): sequences that are on, newest first, at most three. */
  sequences: { id: string; name: string; emails: number; personal: boolean }[]
  /** What emails brought (last 90 days, last click within 7 days), or null before any click. */
  brought: { rsvps: number; bookings: number; joins: number; purchases: number; clicks: number } | null
  /** Autopilot: how many follow-ups are on and whether every one asks first. Null when Autopilot is off. */
  autopilot: { on: number; asksFirst: boolean } | null
}

export async function loadEmailHome(spaceId: string, nowMs: number = Date.now()): Promise<EmailHome> {
  const autopilotLive = envFlag('SPACE_AUTOPILOT_ENABLED')
  const [campaigns, awaiting, outcomes, autopilot, sequenceRows, held] = await Promise.all([
    listSpaceCampaigns(spaceId),
    listAwaitingApproval(spaceId),
    loadSpaceEmailOutcomes(spaceId),
    autopilotLive ? loadAutopilot(spaceId) : Promise.resolve(null),
    listSpaceSequences(spaceId).catch(() => []),
    listHeldDripEmails(spaceId).catch(() => []),
  ])
  const approvals = (await isPlatformSpace(spaceId).catch(() => false)) && (await approverGate()).ok
    ? await listCampaignsAwaitingApproval(spaceId)
    : []
  const firstVisit = campaigns.length === 0
  const reach = firstVisit ? await audienceCount(spaceId, {}).catch(() => null) : null

  const failedRow = campaigns.find(
    (c) => c.status === 'failed' && nowMs - Date.parse(c.createdAt ?? '') <= FAILED_WINDOW_MS,
  )
  const comingUp = campaigns
    .filter((c) => c.status === 'scheduled' && c.scheduledFor)
    .sort((a, b) => Date.parse(a.scheduledFor!) - Date.parse(b.scheduledFor!))
    .slice(0, 3)
    .map((c) => ({ id: c.id, subject: c.subject, at: c.scheduledFor!, people: c.recipientCount }))

  const sum = (k: 'rsvps' | 'bookings' | 'joins' | 'purchases') => outcomes.rows.reduce((n, r) => n + r[k], 0)
  const brought = outcomes.clicks > 0
    ? { rsvps: sum('rsvps'), bookings: sum('bookings'), joins: sum('joins'), purchases: sum('purchases'), clicks: outcomes.clicks }
    : null

  const onRows = autopilot?.rows.filter((r) => r.on) ?? []
  return {
    firstVisit,
    reach,
    failed: failedRow ? { id: failedRow.id, subject: failedRow.subject, reason: failedRow.sendError } : null,
    waiting: awaiting.length,
    held: held.length,
    approvals,
    comingUp,
    sequences: sequenceRows
      .filter((q) => q.enabled)
      .slice(0, 3)
      .map((q) => ({ id: q.id, name: q.name, emails: q.steps.length, personal: q.mode === 'personal' })),
    brought,
    autopilot: autopilot && autopilot.rows.length > 0 ? { on: onRows.length, asksFirst: !autopilot.sendsOnItsOwn } : null,
  }
}
