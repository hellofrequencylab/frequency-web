import 'server-only'

// The event a quick builder just posted (LIVE-3532, LIVE-3949): the slug of the newest event this person posted in the
// last day, read under their own session (RLS). The builder stamps host_id; a series answers with its first date (the
// row with no parent). Post Your Event and Start a Series open their done card on it, whether or not the person runs a
// Space, because an event posted by someone with no Space is their own standalone event.

import { createClient } from '@/lib/supabase/server'

export async function newestPostedEventSlug({ profileId, series, slug: requested }: { profileId: string; series: boolean; slug?: string }) {
  const supabase = await createClient()
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const query = supabase
    .from('events')
    .select('slug, space_id, host_space_id')
    .eq('host_id', profileId)
    .eq('status', 'published')
    .eq('visibility', 'public')
    .or('is_cancelled.is.null,is_cancelled.eq.false')
    .is('removed_at', null)
    .is('parent_event_id', null)
  // A direct receipt must never drift to a subsequently published event.
  if (requested !== undefined) {
    if (typeof requested !== 'string' || !requested || requested.length > 256 || /[/?#\\]/.test(requested)) return null
    query.eq('slug', requested)
  } else {
    query.gte('created_at', since)
  }
  const { data } = await (series ? query.not('recurrence_rule', 'is', null) : query.is('recurrence_rule', null))
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!data) return null
  // Older imports may have a blank or malformed slug. Only the verified host is a safe fallback.
  const slug = data.slug && !/[/?#\\]/.test(data.slug) && !/^\.{1,2}$/.test(data.slug) ? data.slug : null
  return { slug, spaceId: data.space_id ?? data.host_space_id }
}
