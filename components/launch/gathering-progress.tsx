import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { buttonClasses } from '@/components/ui/button'
import { creatorWindow, gatheringProgress, type Gathering } from '@/lib/launch/gathering-progress'

/** Only the signed-in owner, with their own session. No staff preview, account-wide scans or mail. */
async function loadProgress(spaceId: string, ownerId: string) {
  const now = new Date()
  if (!creatorWindow(now)) return null
  try {
    const db = await createClient()
    const { data: space, error } = await db.from('spaces').select('id')
      .eq('id', spaceId).eq('owner_profile_id', ownerId).eq('status', 'active')
      .neq('type', 'root').eq('is_sandbox', false).maybeSingle()
    if (error || !space) return null

    // A venue listing cannot complete a hosting step. Prefer an event happening now, then the next date.
    const events = () => db.from('events').select('id, slug, starts_at, ends_at, published_at')
      .eq('host_id', ownerId).or(`host_space_id.eq.${spaceId},and(host_space_id.is.null,space_id.eq.${spaceId})`)
      .eq('status', 'published').eq('visibility', 'public').eq('is_cancelled', false).is('removed_at', null)
      .gte('starts_at', '2027-01-01T08:00:00Z')
    const [prior, next] = await Promise.all([
      events().lte('starts_at', now.toISOString()).order('starts_at', { ascending: false }).limit(1).maybeSingle(),
      events().gt('starts_at', now.toISOString()).order('starts_at', { ascending: true }).limit(1).maybeSingle(),
    ])
    if (prior.error || next.error) return null
    const last = prior.data as Gathering | null
    const current = last && gatheringProgress(spaceId, last, false, now)?.step === 'door'
    const event = current ? last : (next.data as Gathering | null) ?? last
    let hasSeat = false
    if (event && Date.parse(event.starts_at) > now.getTime()) {
      const seats = await db.from('event_rsvps').select('id')
        .eq('event_id', event.id).eq('status', 'going').in('approval_status', ['approved', 'none'])
        .or(`profile_id.is.null,profile_id.neq.${ownerId}`).limit(1)
      if (seats.error) return null
      hasSeat = !!seats.data?.length
    }
    return gatheringProgress(spaceId, event, hasSeat, now)
  } catch {
    return null
  }
}

export async function GatheringProgressCard({ spaceId, ownerId }: { spaceId: string; ownerId: string }) {
  const card = await loadProgress(spaceId, ownerId)
  if (!card) return null
  return (
    <section aria-label="Creator Beta" className="rounded-card border border-border bg-surface-elevated px-4 py-4">
      <p className="text-meta font-semibold text-muted">Creator Beta · {card.published ? 'Gathering published' : 'First gathering'}</p>
      <h2 className="mt-1 text-body font-semibold text-text">{card.title}</h2>
      <p className="mt-1 text-body-sm text-muted">{card.body}</p>
      <Link href={card.href} className={buttonClasses('primary', 'sm', 'mt-3')}>{card.action}</Link>
    </section>
  )
}
