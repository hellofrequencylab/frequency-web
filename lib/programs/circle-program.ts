// Which house Program a Circle belongs to (lib/programs/house-programs.ts), read from the database.
//
// Small reads through the CALLER'S client, under RLS (no service role): the Circle (its slug, status, its
// Space, its Channels and the Starter it came from), its Channels' slugs, and that Starter's slug. The public
// Circle page passes the anonymous public client; the member Circle page passes the viewer's session
// client. Both already let that reader see the Circle and active Starters. Fails safe to null: a page
// without the Program line is the page as it was.

import type { SupabaseClient } from '@supabase/supabase-js'
import { programForCircle, type CircleProgram } from './house-programs'

export async function loadCircleProgram(client: SupabaseClient, circleId: string): Promise<CircleProgram | null> {
  try {
    const [{ data }, { data: links }] = await Promise.all([
      client
        .from('circles')
        .select('slug, status, origin_template_id, topical_channel_id, space:spaces!space_id ( slug )')
        .eq('id', circleId)
        .maybeSingle(),
      client.from('circle_channels').select('topical_channel_id').eq('circle_id', circleId),
    ])
    const row = data as {
      slug: string | null
      status: string | null
      origin_template_id: string | null
      topical_channel_id: string | null
      space: { slug: string | null } | null
    } | null
    if (!row) return null
    // The one rule (ADR-2041): the Program is one of the Circle's Channels. Read their slugs.
    const ids = [row.topical_channel_id, ...((links ?? []) as { topical_channel_id: string }[]).map((l) => l.topical_channel_id)]
      .filter((id): id is string => !!id)
    let channelSlugs: string[] = []
    if (ids.length > 0) {
      const { data: chans } = await client.from('topical_channels').select('slug').in('id', ids)
      channelSlugs = ((chans ?? []) as { slug: string }[]).map((c) => c.slug)
    }
    let originStarterSlug: string | null = null
    if (row.origin_template_id) {
      const { data: t } = await client.from('circle_templates').select('slug').eq('id', row.origin_template_id).maybeSingle()
      originStarterSlug = (t as { slug: string | null } | null)?.slug ?? null
    }
    return programForCircle({ slug: row.slug, spaceSlug: row.space?.slug ?? null, originStarterSlug, channelSlugs, status: row.status })
  } catch {
    return null
  }
}
