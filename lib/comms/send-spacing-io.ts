import 'server-only'
// authz-delegated: called only by the drip runner's personal path (lib/spaces/drip-runner.ts, a CRON_SECRET job) with
// the service client; it reads platform send ledgers for one address and writes nothing.
// THE CROSS-FLOW SEND SPACING (EMAIL-116), the IO half. Reads, for one address, the last time ANY flow emailed it in
// the spacing window and any scheduled campaign of the same Space that includes it, then asks the pure rule
// (lib/comms/send-spacing.ts) whether an outreach step may go now. The sources, so no flow is invisible:
//   - email_events 'sent': everything Resend sent (campaigns, lifecycle, nurture, receipts, Resend-lane outreach).
//   - lifecycle_send_log: every capped send, including a reservation whose provider event has not landed yet.
//   - comms_conversations.last_outbound_at: one to one notes, the Gmail lane and the Deal drawer included.
//   - campaigns status 'scheduled' within the window, audience resolved once per campaign per few minutes.
// FAIL CLOSED: any read error answers 'fault' and the caller waits and looks again. A late note beats a doubled one.

import type { SupabaseClient } from '@supabase/supabase-js'
import { SEND_SPACING_HOURS, spacingHoldUntil } from './send-spacing'

export type SpacingVerdict = { kind: 'ok' } | { kind: 'hold'; until: Date } | { kind: 'fault' }

const HOUR_MS = 3_600_000
const AUDIENCE_TTL_MS = 5 * 60_000
const audienceCache = new Map<string, { at: number; emails: ReadonlySet<string> | null }>()

/** The addresses a scheduled root-Space campaign will reach (null when it cannot be resolved: treated as everyone). */
async function campaignAudience(campaignId: string, segment: string): Promise<ReadonlySet<string> | null> {
  const hit = audienceCache.get(campaignId)
  if (hit && Date.now() - hit.at < AUDIENCE_TTL_MS) return hit.emails
  let emails: ReadonlySet<string> | null = null
  try {
    const { resolveSegment } = await import('@/lib/studio/campaigns')
    const rows = await resolveSegment(segment)
    emails = new Set(rows.map((r) => r.email.trim().toLowerCase()))
  } catch {
    emails = null
  }
  audienceCache.set(campaignId, { at: Date.now(), emails })
  return emails
}

type Res<T> = { data: T | null; error: unknown }

/** Whether an outreach step to `email` may go now (EMAIL-116). */
export async function outreachSpacing(
  admin: SupabaseClient,
  input: { email: string; contactId: string | null; spaceId: string; rootSpaceId: string | null; now?: Date },
): Promise<SpacingVerdict> {
  const now = input.now ?? new Date()
  const email = input.email.trim().toLowerCase()
  const since = new Date(now.getTime() - SEND_SPACING_HOURS * HOUR_MS).toISOString()
  const until = new Date(now.getTime() + SEND_SPACING_HOURS * HOUR_MS).toISOString()
  try {
    const convFilter = input.contactId
      ? `contact_id.eq.${input.contactId},external_email.eq."${email.replace(/"/g, '')}"`
      : `external_email.eq."${email.replace(/"/g, '')}"`
    const [events, logged, convs, campaigns] = (await Promise.all([
      admin.from('email_events').select('created_at').eq('email', email).eq('event_type', 'sent').gte('created_at', since).order('created_at', { ascending: false }).limit(1),
      admin.from('lifecycle_send_log').select('sent_at').eq('recipient', email).gte('sent_at', since).order('sent_at', { ascending: false }).limit(1),
      admin.from('comms_conversations').select('last_outbound_at').or(convFilter).gte('last_outbound_at', since).order('last_outbound_at', { ascending: false }).limit(1),
      admin.from('campaigns').select('id, segment, scheduled_for').eq('space_id', input.spaceId).eq('status', 'scheduled').gte('scheduled_for', since).lte('scheduled_for', until),
    ])) as [Res<{ created_at: string }[]>, Res<{ sent_at: string }[]>, Res<{ last_outbound_at: string }[]>, Res<{ id: string; segment: string; scheduled_for: string }[]>]
    if (events.error || logged.error || convs.error || campaigns.error) return { kind: 'fault' }

    const lastSent = [events.data?.[0]?.created_at, logged.data?.[0]?.sent_at, convs.data?.[0]?.last_outbound_at]
    const upcoming: string[] = []
    for (const c of campaigns.data ?? []) {
      // Only the root Space's audiences resolve by segment here; another Space's scheduled campaign is read as
      // reaching everyone in it, the cautious reading.
      const audience = input.spaceId === input.rootSpaceId ? await campaignAudience(c.id, c.segment) : null
      if (audience === null || audience.has(email)) upcoming.push(c.scheduled_for)
    }
    const hold = spacingHoldUntil(now, lastSent, upcoming)
    return hold ? { kind: 'hold', until: hold } : { kind: 'ok' }
  } catch {
    return { kind: 'fault' }
  }
}
