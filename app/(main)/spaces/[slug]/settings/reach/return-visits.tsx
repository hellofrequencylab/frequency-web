import 'server-only'
import { SectionHeader } from '@/components/ui/section-header'
import { getCallerProfile } from '@/lib/auth'
import { loyaltyEnabled, loyaltyOwnerGate } from '@/lib/loyalty/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { completeReachRows } from '@/lib/spaces/reach-pages'
import { getSpaceById } from '@/lib/spaces/store'
import { createAdminClient } from '@/lib/supabase/admin'

type Visit = { person: string | null; day: string }

// A repeat means a different day. No identity or raw attendance reaches the page.
function returningPeople(rows: Visit[] | null) {
  if (!rows) return null
  const first = new Map<string, string>()
  const repeat = new Set<string>()
  for (const { person, day } of rows) {
    if (!person) continue
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0, 10) !== day) return null
    if (!first.has(person)) first.set(person, day)
    else if (first.get(person) !== day) repeat.add(person)
  }
  return { total: first.size, repeat: repeat.size }
}

// Independent of the QR feature. Most visits start without a scan.
async function readVisits(spaceId: string, from: string, until: string) {
  const caller = await getCallerProfile()
  if (!spaceId || !caller) return
  const space = await getSpaceById(spaceId)
  if (space?.id !== spaceId || space.status !== 'active' || space.ownerProfileId !== caller.id) return
  const caps = await getSpaceCapabilities(space, caller.id)
  if (!caps.canEditProfile) return
  const events = spaceFunctionAccess(space, 'events', caps.role)
  const regulars = events && loyaltyEnabled() && !!await loyaltyOwnerGate(spaceId)
  const db = createAdminClient()
  const [views, stamps, seats, tickets] = await Promise.all([
    completeReachRows(() => db.from('engagement_events')
      .select('id, actor_profile_id, created_at', { count: 'exact' })
      .eq('event_type', 'space.profile_view').eq('context->>spaceId', spaceId)
      .gte('created_at', from).lt('created_at', until).not('actor_profile_id', 'is', null)),
    regulars ? completeReachRows(() => db.from('loyalty_stamps')
      .select('id, profile_id, visit_day', { count: 'exact' }).eq('space_id', spaceId)
      .eq('kind', 'visit').gte('created_at', from).lt('created_at', until)) : [],
    events ? completeReachRows(() => db.from('event_rsvps')
      .select('id, profile_id, attended_at, events!inner(host_space_id)', { count: 'exact' })
      .eq('events.host_space_id', spaceId).eq('events.status', 'published').or('is_cancelled.is.null,is_cancelled.eq.false', { referencedTable: 'events' })
      .eq('status', 'going').in('approval_status', ['approved', 'none']).is('from_ticket_id', null)
      .not('profile_id', 'is', null).gte('attended_at', from).lt('attended_at', until)) : [],
    events ? completeReachRows(() => db.from('event_tickets')
      .select('id, buyer_profile_id, attended_at, events!inner(host_space_id)', { count: 'exact' })
      .eq('events.host_space_id', spaceId).eq('events.status', 'published').or('is_cancelled.is.null,is_cancelled.eq.false', { referencedTable: 'events' })
      .eq('status', 'succeeded').is('refunded_at', null)
      .not('buyer_profile_id', 'is', null).gte('attended_at', from).lt('attended_at', until)) : [],
  ])
  const page = returningPeople(views?.map(row => ({
    person: row.actor_profile_id === caller.id ? null : row.actor_profile_id,
    day: new Date(row.created_at).toISOString().slice(0, 10),
  })) ?? null)
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: space.timeZone || 'UTC' })
  const localDay = (value: string | null) => value ? day.format(new Date(value)) : ''
  const visits = returningPeople(stamps && seats && tickets ? [
    ...stamps.map(row => ({ person: row.profile_id, day: row.visit_day })),
    ...seats.map(row => ({ person: row.profile_id, day: localDay(row.attended_at) })),
    ...tickets.map(row => ({ person: row.buyer_profile_id, day: localDay(row.attended_at) })),
  ] : null)
  return { page, visits, regulars, events }
}

export async function ReturnVisits({ spaceId, from, until, days }: {
  spaceId: string; from: string; until: string; days: number
}) {
  const report = await readVisits(spaceId, from, until).catch(() => null)
  if (!report) return null
  const figures = [{ label: 'Space page', counts: report.page }]
  if (report.events) figures.push({ label: 'Check-ins', counts: report.visits })
  return (
    <section aria-labelledby="return-visits" className="mt-8">
      <SectionHeader id="return-visits" title={`People who came back, last ${days} days`} />
      <dl className="grid gap-3 sm:grid-cols-2">
        {figures.map(({ label, counts }) => (
          <div key={label} className="rounded-card border border-border p-4">
            <dt className="text-body-sm text-muted">{label}</dt>
            <dd className="font-semibold tabular-nums">
              {counts ? `${counts.repeat} of ${counts.total} returned on another day` : 'A complete count is unavailable.'}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-meta text-muted">
        Each count includes people we can recognize on two or more days, with or without a scan.
        Page views use UTC days and exclude your own visits.
        {report.events && ` Check-ins use your Space’s local days and include event attendance${report.regulars ? ' and Regulars visits' : ''}.`}
        {' '}We never guess whether two anonymous visits came from the same person.
      </p>
    </section>
  )
}
