import 'server-only'

// The READ half of the one delivery truth (lib/email-studio/campaign-delivery.ts): every campaign's per-person events
// from the Resend webhook ledger, and the people each send meant to reach. Both read BY CAMPAIGN id and page past
// PostgREST's 1,000-row cap. Every Marketing screen calls these, so the Sent list, a send's people list and the
// Control panel all count the same rows. FAIL-SAFE: an unreadable ledger returns empty maps, never throws.

import { createAdminClient } from '@/lib/supabase/admin'
import { readAllPages } from '@/lib/studio/campaigns'
import { groupEventsByEmail, tallyDelivery, type DeliveryTally } from '@/lib/email-studio/campaign-delivery'

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>
type Loose = {
  from: (t: string) => {
    select: (c: string) => {
      in: (col: string, vals: string[]) => { order: (c: string, o: { ascending: boolean }) => { range: (a: number, b: number) => Page<Record<string, string | null>> } }
    }
  }
}
const db = () => createAdminClient() as unknown as Loose

/** How many ids ride in one `.in()` (they go in the URL). */
const CHUNK = 50

async function readByCampaign(table: string, cols: string, ids: string[]): Promise<Record<string, string | null>[]> {
  const out: Record<string, string | null>[] = []
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK)
    out.push(...(await readAllPages((from, to) => db().from(table).select(cols).in('campaign_id', chunk).order('id', { ascending: true }).range(from, to))))
  }
  return out
}

/** campaign id -> (lowercased email -> the event types Resend recorded). */
export async function readCampaignEvents(campaignIds: string[]): Promise<Map<string, Map<string, Set<string>>>> {
  const out = new Map<string, Map<string, Set<string>>>()
  const ids = [...new Set(campaignIds.filter(Boolean))]
  if (!ids.length) return out
  try {
    const rows = await readByCampaign('email_events', 'id, campaign_id, email, event_type', ids)
    const flat = new Map<string, { email: string | null; event_type: string }[]>()
    for (const r of rows) {
      const id = r.campaign_id
      if (!id || !r.event_type) continue
      const list = flat.get(id) ?? []
      list.push({ email: r.email, event_type: r.event_type })
      flat.set(id, list)
    }
    for (const [id, list] of flat) out.set(id, groupEventsByEmail(list))
  } catch {
    /* fail-safe */
  }
  return out
}

/** campaign id -> the lowercased emails its send rows meant to reach. */
export async function readCampaignIntended(campaignIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  const ids = [...new Set(campaignIds.filter(Boolean))]
  if (!ids.length) return out
  try {
    const rows = await readByCampaign('outreach_sends', 'id, campaign_id, email', ids)
    for (const r of rows) {
      if (!r.campaign_id || !r.email) continue
      const list = out.get(r.campaign_id) ?? []
      list.push(r.email.trim().toLowerCase())
      out.set(r.campaign_id, list)
    }
  } catch {
    /* fail-safe */
  }
  return out
}

/** People-level tallies for each campaign, from the two reads above. */
export async function readCampaignTallies(campaignIds: string[]): Promise<Map<string, DeliveryTally>> {
  const [events, intended] = await Promise.all([readCampaignEvents(campaignIds), readCampaignIntended(campaignIds)])
  const out = new Map<string, DeliveryTally>()
  for (const id of campaignIds) out.set(id, tallyDelivery(intended.get(id) ?? [], events.get(id) ?? new Map()))
  return out
}
