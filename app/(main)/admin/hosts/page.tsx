import Link from 'next/link'
import { CalendarX, CalendarClock, CalendarCheck, Sprout, Target, Users } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { ExpansionTab } from '@/components/admin/insights/expansion-tab'
import { AdminTemplate } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { SectionHeader } from '@/components/ui/section-header'
import { SegmentedLinks } from '@/components/ui/segmented-control'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { formatDateShort } from '@/lib/format-date'
import { HOME_TZ } from '@/lib/time/home-zone'
import { cn } from '@/lib/utils'
import { loadHostHealth } from '@/lib/ops/host-health'
import {
  HOSTS_HREF,
  NEW_SPACE_DAYS,
  WEEKLY_RULE,
  WEEKS,
  atZero,
  filterHosts,
  gettingRsvps,
  hostFilter,
  noUpcoming,
  type HostFilter,
  type HostRow,
} from '@/lib/ops/host-health-core'

// /admin/hosts (LIVE-3742): every host, and whether anyone is RSVPing to their events. The year-one goal
// is 20 outside hosts with weekly RSVPs; this page says who is getting RSVPs, who is at zero, and what to
// say to each, worst first. Read-only and staff-only. The rules live in lib/ops/host-health-core.ts.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Host health' }

const CHIPS: { key: HostFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'getting', label: 'Getting RSVPs' },
  { key: 'zero', label: 'At zero' },
  { key: 'no-upcoming', label: 'No upcoming event' },
  { key: 'own', label: "Frequency's own" },
]

const href = (f: HostFilter) => (f === 'all' ? HOSTS_HREF : `${HOSTS_HREF}?show=${f}`)

const day = (iso: string | null) => (iso ? formatDateShort(iso, HOME_TZ) : 'None')

function ago(iso: string | null, now: number): string {
  if (!iso) return 'Not seen'
  const days = Math.floor((now - Date.parse(iso)) / (24 * 60 * 60 * 1000))
  if (!Number.isFinite(days)) return 'Not seen'
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return days < 60 ? `${days} days ago` : `${Math.round(days / 30)} months ago`
}

const thCls = 'px-3 py-2 text-left text-meta font-semibold text-subtle'
const tdCls = 'px-3 py-2.5 align-top text-body-sm'
const linkCls = 'text-meta text-muted underline-offset-2 hover:text-text hover:underline'

/** Four small bars, oldest week first: filled when that week had an RSVP. */
function Weeks({ row }: { row: HostRow }) {
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden className="flex items-end gap-0.5">
        {row.weeks.map((n, i) => (
          <span key={i} className={cn('w-1.5 rounded-sm', n > 0 ? 'h-4 bg-success' : 'h-1.5 bg-border-strong')} />
        ))}
      </span>
      <span className="text-muted">
        {row.weeksWithRsvps} of {WEEKS}
      </span>
    </div>
  )
}

function StatusBadge({ row }: { row: HostRow }) {
  if (row.own) return <Badge size="sm">Frequency&apos;s own</Badge>
  if (row.weekly) return <Badge tone="success" size="sm">Weekly</Badge>
  if (atZero(row)) return <Badge tone="danger" size="sm">At zero</Badge>
  if (gettingRsvps(row)) return <Badge tone="primary" size="sm">Getting RSVPs</Badge>
  if (noUpcoming(row)) return <Badge tone="warning" size="sm">No upcoming event</Badge>
  return <Badge size="sm">Quiet</Badge>
}

function HostTableRow({ row, now }: { row: HostRow; now: number }) {
  return (
    <tr className="border-b border-border last:border-b-0">
      <td className={cn(tdCls, 'min-w-55')}>
        <div className="flex flex-wrap items-center gap-2">
          {row.href ? (
            <Link href={row.href} className="font-semibold text-text underline-offset-2 hover:underline">
              {row.name}
            </Link>
          ) : (
            <span className="font-semibold text-text">{row.name}</span>
          )}
          <StatusBadge row={row} />
        </div>
        <p className="mt-1 text-meta text-muted">
          {row.kind === 'space' ? 'Space' : 'Member'}
          {row.ownReason ? ` · ${row.ownReason}` : ''}
          {row.newSpace ? ' · New' : ''}
        </p>
        {!row.own && (
          <p className="mt-1 text-meta text-muted">
            First outside RSVP · {day(row.signals['host.first_outside_rsvp'])}
            {' · '}Returning guests · {row.signals['host.repeat_attendee']}
          </p>
        )}
        <p className="mt-1 text-body-sm text-text">{row.suggestion}</p>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
          {row.eventsHref && <Link href={row.eventsHref} className={linkCls}>Their events</Link>}
          {row.adminHref && <Link href={row.adminHref} className={linkCls}>Space in the Console</Link>}
          {row.crmHref && row.crmLabel && <Link href={row.crmHref} className={linkCls}>{row.crmLabel}</Link>}
        </div>
      </td>
      <td className={cn(tdCls, 'text-right tabular-nums')}>
        {row.upcoming}
        {row.upcomingDrafts > 0 && <span className="block text-meta text-muted">{row.upcomingDrafts} in draft</span>}
      </td>
      <td className={cn(tdCls, 'text-right tabular-nums')}>{row.rsvps7}</td>
      <td className={cn(tdCls, 'text-right tabular-nums')}>{row.rsvps30}</td>
      <td className={tdCls}><Weeks row={row} /></td>
      <td className={cn(tdCls, 'whitespace-nowrap')}>{day(row.lastEventAt)}</td>
      <td className={cn(tdCls, 'whitespace-nowrap')}>{day(row.nextEventAt)}</td>
      <td className={cn(tdCls, 'whitespace-nowrap text-muted')}>{ago(row.lastActiveAt, now)}</td>
    </tr>
  )
}

export default async function AdminHostsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  // Site Admin and up, plus the staff who run events and community day to day.
  await requireAdmin('admin', { staff: 'community' })
  const filter = hostFilter((await searchParams).show)
  const health = await loadHostHealth()
  const n = health.numbers

  if (!health.available || !n) {
    return (
      <AdminTemplate eyebrow="Business" title="Host health" description="Who is getting RSVPs and who is at zero.">
        <EmptyState
          variant="error"
          icon={Users}
          title="Host health is not available right now"
          description="The events, RSVPs or Spaces could not be read, so no numbers are shown. Nothing is wrong with the hosts themselves. Try again in a minute."
        />
      </AdminTemplate>
    )
  }

  const now = Date.parse(health.generatedAt)
  const rows = filterHosts(health.rows, filter)
  const chip = CHIPS.find((c) => c.key === filter)?.label ?? 'All'

  return (
    <AdminTemplate
      eyebrow="Business"
      title="Host health"
      description={`Every host, worst first: who is getting RSVPs, who is at zero, and what to say to each. The goal is ${n.outsideHostsWeeklyTarget} outside hosts with weekly RSVPs.`}
      width="wide"
    >
      <div className="space-y-8">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard
            label="Hosts with weekly RSVPs"
            value={`${n.outsideHostsWeekly} of ${n.outsideHostsWeeklyTarget}`}
            icon={Target}
            detail={`Outside hosts with ${WEEKLY_RULE}`}
            href={href('getting')}
          />
          <StatCard label="Getting RSVPs" value={n.hostsWithRsvps30d} icon={CalendarCheck} detail={`Of ${n.outsideHosts} outside hosts, any RSVP in the last 30 days`} href={href('getting')} />
          <StatCard label="At zero" value={n.hostsAtZero} icon={CalendarClock} detail="Events coming up and no RSVPs on them" href={href('zero')} />
          <StatCard label="No upcoming event" value={n.hostsNoUpcoming} icon={CalendarX} detail="Nothing on the calendar" href={href('no-upcoming')} />
          <StatCard label="New Spaces with no event" value={`${n.newSpacesNoEvent} of ${n.newSpaces}`} icon={Sprout} detail={`Spaces made in the last ${NEW_SPACE_DAYS} days`} href={href('no-upcoming')} />
        </div>

        <div className="space-y-3">
          <SegmentedLinks label="Which hosts to show" activeHref={href(filter)} links={CHIPS.map((c) => ({ href: href(c.key), label: c.label }))} />
          {health.unreadable.length > 0 && (
            <p className="text-body-sm text-muted">Some things could not be read, so this page may be partial: {health.unreadable.join(', ')}.</p>
          )}
        </div>

        <section aria-labelledby="hosts-list">
          <SectionHeader id="hosts-list" title={filter === 'all' ? 'Every host' : chip} count={rows.length} />
          {rows.length === 0 ? (
            <EmptyState
              variant="first-use"
              icon={Users}
              title={filter === 'getting' ? 'No host is getting RSVPs yet' : 'No hosts here'}
              description={filter === 'getting' ? 'When someone RSVPs to an outside host’s event, that host shows up here.' : 'Try another filter to see the rest of the hosts.'}
            />
          ) : (
            <div className="overflow-x-auto rounded-card border border-border bg-surface lift-1">
              <table className="w-full min-w-230 border-collapse">
                <thead>
                  <tr className="border-b border-border">
                    <th className={thCls}>Host and what to do</th>
                    <th className={cn(thCls, 'text-right')}>Upcoming events</th>
                    <th className={cn(thCls, 'text-right')}>RSVPs, 7 days</th>
                    <th className={cn(thCls, 'text-right')}>RSVPs, 30 days</th>
                    <th className={thCls}>Weeks with RSVPs</th>
                    <th className={thCls}>Last event</th>
                    <th className={thCls}>Next event</th>
                    <th className={thCls}>Last active</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <HostTableRow key={row.key} row={row} now={now} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section aria-labelledby="hosts-unclaimed">
          <SectionHeader id="hosts-unclaimed" title="Listings nobody has claimed" href="/admin/events" />
          <p className="text-body-sm text-muted">
            {n.unclaimedDates} event dates from {n.unclaimedOrganizers} organizers were put up by Frequency and are still waiting for their organizer to
            claim them ({n.unclaimedUpcomingDates} still to come, {n.unclaimedRsvps} RSVPs so far). They are not hosts yet, so they are not in the list
            or the numbers above. Send each organizer their claim link from Events.
          </p>
        </section>

        <section aria-labelledby="hosts-rules">
          <SectionHeader id="hosts-rules" title="How this is counted" />
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-muted">
            <li>A host is a Space, or a member who hosts events or a Circle of their own. A member who owns a Space is counted once, as that Space.</li>
            <li>Weekly RSVPs means {WEEKLY_RULE}. A week is 7 days, counted back from now, by when the RSVP was made.</li>
            <li>
              An RSVP is someone marked as going. Guests without an account count too: {n.guestRsvpsCounted} of the {n.rsvpsCounted} RSVPs counted here came
              from guests.
            </li>
            <li>
              Left out: the host&apos;s own RSVP, the Frequency team and our test addresses ({n.rsvpsLeftOut} RSVPs). Requests still waiting on a host&apos;s
              approval are not counted.
            </li>
            <li>The first outside RSVP is the earliest confirmed seat still on file. A returning guest has a recorded check-in on two different event dates, Pacific time. Missing check-ins leave attendance unknown.</li>
            <li>An event is one published date that is not cancelled. Each date of a series counts. Drafts are shown beside, never counted.</li>
            <li>
              Frequency&apos;s own ({n.ownHosts}) are the Frequency Space, Spaces held by the Frequency account or the team, and Spaces with no owner. They never
              count toward the {n.outsideHostsWeeklyTarget}.
            </li>
          </ul>
        </section>
        {/* Cities (LIVE-4522): the old Insights Expansion tab and Density by city, one city table beside the hosts. */}
        <ExpansionTab />
      </div>
    </AdminTemplate>
  )
}
