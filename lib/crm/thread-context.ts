import 'server-only'
import { createClient } from '@/lib/supabase/server'

type CampaignMention = { id: string; subject: string; at: string; related: boolean }
export type ThreadContext = { consent: string; campaigns?: CampaignMention[] | null }

// The authorized inbox already resolved the thread and verified both Space and contact. The
// campaign ID only labels a send independently confirmed under this operator's RLS policies.
async function recentCampaigns(
  db: Awaited<ReturnType<typeof createClient>>, spaceId: string, contactId: string, linked: string | null,
): Promise<CampaignMention[] | null> {
  try {
    const sends = await db.from('outreach_sends').select('campaign_id, created_at')
      .eq('space_id', spaceId).eq('contact_id', contactId).in('status', ['sent', 'delivered'])
      .order('created_at', { ascending: false }).limit(20)
    if (sends.error || !sends.data) return null
    const seen = new Map<string, string>()
    for (const r of sends.data) {
      if (r.campaign_id && !seen.has(r.campaign_id)) seen.set(r.campaign_id, r.created_at)
    }
    if (!seen.size) return []
    const { data, error } = await db.from('campaigns').select('id, subject, sent_at')
      .eq('space_id', spaceId).in('id', [...seen.keys()])
    if (error || !data) return null
    return data.flatMap(c => {
      const at = c.sent_at ?? seen.get(c.id)
      return at ? [{ id: c.id, subject: c.subject || 'Email campaign', at, related: linked === c.id }] : []
    }).sort((a, b) => Number(b.related) - Number(a.related) || b.at.localeCompare(a.at)).slice(0, 3)
  } catch {
    return null
  }
}

// The caller checks management and CRM permissions, then the separate email feature.
// These labels describe consent on the contact. They never authorize a send.
export async function threadContext(
  spaceId: string, contactId: string, campaignId: string | null, canReadEmail: boolean,
): Promise<ThreadContext | null> {
  try {
    const db = await createClient()
    const { data, error } = await db.from('contacts')
      .select('consent_state').eq('space_id', spaceId).eq('id', contactId).maybeSingle()
    if (error || !data) return null
    const consent = data.consent_state === 'subscribed' ? 'Marketing opt-in recorded.'
      : data.consent_state === 'unsubscribed' ? 'Opted out of marketing.' : 'No marketing opt-in on file.'
    return canReadEmail
      ? { consent, campaigns: await recentCampaigns(db, spaceId, contactId, campaignId) }
      : { consent }
  } catch {
    return null
  }
}
