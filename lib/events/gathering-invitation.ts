import { betaOverAt } from '@/lib/core/launch-dates'

export type PublicGathering = {
  id: string
  host_id: string | null
  slug: string
  status: string
  visibility: string
  is_cancelled: boolean | null
  removed_at: string | null
  starts_at: string
  ends_at: string | null
}

/** Use only public event paths. No incoming query, identity or campaign label is propagated. */
export function gatheringInvitation(event: PublicGathering, actor: string | null, now: Date) {
  if (!actor || actor !== event.host_id || event.status !== 'published' || event.visibility !== 'public' ||
    event.is_cancelled !== false || event.removed_at !== null || !/^[a-z0-9][a-z0-9_-]*$/i.test(event.slug)) return null
  const first = Date.parse('2027-01-01T08:00:00Z')
  const start = Date.parse(event.starts_at)
  const end = event.ends_at ? Date.parse(event.ends_at) : start + 2 * 60 * 60_000
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || start < first ||
    !Number.isFinite(now.getTime()) || now.getTime() < first || betaOverAt(now)) return null

  const base = '/events/' + event.slug
  if (now.getTime() >= end) return { step: 'again', href: '/events/new?duplicate=' + encodeURIComponent(event.id) } as const
  if (now.getTime() >= start - 60 * 60_000) return { step: 'door', href: base + '/manage?section=guests' } as const
  // Use the existing first-touch schema. Internal calendar placement must not replace an acquisition source.
  return {
    step: 'invite',
    links: [
      { label: 'Your invitation', href: base + '?utm_source=share&utm_medium=social&utm_content=host_invite' },
      { label: 'Partner listing', href: base + '?utm_source=partner&utm_medium=referral&utm_content=partner_listing' },
      { label: 'Frequency feature', href: base + '?utm_content=frequency_calendar' },
    ],
  } as const
}
