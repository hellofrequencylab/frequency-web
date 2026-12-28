import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

type Send = { space_id: string; campaign_id: string | null; contact_id: string | null; created_at: string; status: string }
type Reply = { space_id: string | null; scope_id: string | null; contact_id: string | null; last_inbound_at: string | null }

// Require the same Space, explicit campaign scope, contact and an earlier recorded send.
// Do not count opens, lookalike addresses or unrelated replies as conversions.
export function responseTotals(spaceId: string, ids: string[], sends: Send[], replies: Reply[]) {
  const campaigns = new Map(ids.map(id => [id, new Map<string, number>()]))
  const totals = new Map<string, number>()
  for (const s of sends) {
    if (s.space_id !== spaceId || !s.contact_id || !s.campaign_id || !['sent', 'delivered'].includes(s.status)) continue
    const sent = campaigns.get(s.campaign_id)
    const at = Date.parse(s.created_at)
    if (sent && Number.isFinite(at)) sent.set(s.contact_id, Math.min(sent.get(s.contact_id) ?? Infinity, at))
  }
  for (const [id, sent] of campaigns) {
    if (sent.size) totals.set(id, 0)
  }
  for (const reply of replies) {
    if (reply.space_id !== spaceId || !reply.scope_id || !reply.contact_id || !reply.last_inbound_at) continue
    const sent = campaigns.get(reply.scope_id)
    if (sent && Date.parse(reply.last_inbound_at) >= (sent.get(reply.contact_id) ?? Infinity)) {
      sent.delete(reply.contact_id)
      totals.set(reply.scope_id, (totals.get(reply.scope_id) ?? 0) + 1)
    }
  }
  return totals
}

// Called only after the Space email and inbox gates. Aggregate the latest campaigns together,
// never return addresses or partial totals for an incomplete read.
export async function campaignResponses(spaceId: string, ids: string[]) {
  if (!spaceId || !ids.length) return null
  try {
    const session = await createClient()
    const [sends, replies] = await Promise.all([
      session.from('outreach_sends').select('space_id, campaign_id, contact_id, created_at, status', { count: 'exact' })
        .eq('space_id', spaceId).in('campaign_id', ids).in('status', ['sent', 'delivered']),
      createAdminClient().from('comms_conversations').select('space_id, scope_id, contact_id, last_inbound_at', { count: 'exact' })
        .eq('space_id', spaceId).eq('scope_kind', 'campaign').in('scope_id', ids).not('last_inbound_at', 'is', null),
    ])
    if (sends.error || replies.error || !sends.data || !replies.data ||
        sends.count !== sends.data.length || replies.count !== replies.data.length) return null
    return responseTotals(spaceId, ids, sends.data, replies.data)
  } catch { return null }
}

/** EMAIL-221 (D8 "Replied" tab): who replied to one campaign, newest first, with the conversation to open. Called
 *  only after the same Space email and inbox gates as campaignResponses (the results page reads it for a writer),
 *  and only for this Space's own contacts. At most `limit` people; null when the read fails. */
export async function campaignRepliers(spaceId: string, campaignId: string, limit = 50): Promise<{ conversationId: string; email: string; name: string | null }[] | null> {
  if (!spaceId || !campaignId) return null
  try {
    const admin = createAdminClient()
    const { data, error } = await admin.from('comms_conversations').select('id, contact_id, last_inbound_at')
      .eq('space_id', spaceId).eq('scope_kind', 'campaign').eq('scope_id', campaignId).not('last_inbound_at', 'is', null)
      .order('last_inbound_at', { ascending: false }).limit(limit)
    if (error || !data) return null
    const ids = [...new Set(data.map((r) => r.contact_id).filter((v): v is string => !!v))]
    if (!ids.length) return []
    const { data: people, error: pErr } = await admin.from('contacts').select('id, email, display_name').eq('space_id', spaceId).in('id', ids)
    if (pErr || !people) return null
    const byId = new Map(people.map((p) => [p.id, p]))
    return data.flatMap((r) => {
      const p = r.contact_id ? byId.get(r.contact_id) : undefined
      return p?.email ? [{ conversationId: r.id, email: p.email.trim().toLowerCase(), name: p.display_name?.trim() || null }] : []
    })
  } catch { return null }
}
