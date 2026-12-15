import 'server-only'

// The event a quick builder just posted (LIVE-3532, LIVE-3949): the slug of the newest event this person posted in the
// last day, read under their own session (RLS). The builder stamps host_id; a series answers with its first date (the
// row with no parent). Post Your Event and Start a Series open their done card on it, whether or not the person runs a
// Space, because an event posted by someone with no Space is their own standalone event.

import { createClient } from '@/lib/supabase/server'

export async function newestPostedEventSlug(profileId: string): Promise<string | null> {
  const supabase = await createClient()
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const { data } = await supabase
    .from('events')
    .select('slug')
    .eq('host_id', profileId)
    .is('parent_event_id', null)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  return data?.slug ?? null
}
