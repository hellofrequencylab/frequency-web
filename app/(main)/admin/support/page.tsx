import { Clock, Hourglass, Inbox, LifeBuoy, MailWarning, Timer } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminFamilyTabs } from '@/components/frequency/admin/admin-family-tabs'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { EmptyState } from '@/components/ui/empty-state'
import { FilterBar } from '@/components/admin/filter-bar'
import { StatCard } from '@/components/ui/stat-card'
import { loadSupportTimes } from '@/lib/ops/support-times'
import { ageWords } from '@/lib/ops/support-times-core'
import { SupportTable } from './support-table'
import { listTickets, ticketStatusCounts } from '@/lib/support/store'
import {
  TYPE_LABELS,
  STATUS_LABELS,
  TICKET_TYPES,
  type TicketStatus,
  type TicketType,
} from '@/lib/support/types'

export const metadata = { title: 'Support conversations · Admin' }

export const dynamic = 'force-dynamic'

const STATUS_KEYS = ['open_all', 'all', ...Object.keys(STATUS_LABELS)] as const

function parseStatus(raw: string | undefined): TicketStatus | 'all' | 'open_all' {
  if (!raw || raw === 'open_all') return 'open_all'
  if (raw === 'all') return 'all'
  if (raw in STATUS_LABELS) return raw as TicketStatus
  return 'open_all'
}

function parseType(raw: string | undefined): TicketType | undefined {
  if (raw && (TICKET_TYPES as readonly string[]).includes(raw)) return raw as TicketType
  return undefined
}

function statusOptionLabel(key: string, counts: Record<string, number>, openCount: number): string {
  if (key === 'open_all') return `Open (${openCount})`
  if (key === 'all') return 'All'
  if (key === 'open') return `New (${counts.open ?? 0})`
  const base = STATUS_LABELS[key as TicketStatus] ?? key
  return `${base} (${counts[key] ?? 0})`
}

// Support console (ADR-159) — the staff triage queue. Wired to the reporter's profile
// (and from there, the CRM). Gate (ADR-223): community host+ OR a staff role with the
// `members` domain (write) — Support/Operations do member assist (docs/ROLES.md
// §System 3). The floor matches the sections.ts link gate exactly (host + `members`).
//
// SCAN-639: filters go through the kit FilterBar (ADR-233), not a local chip row.
// The page already read `status`, `type`, and `q`; type and search had no control.
export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; type?: string; q?: string }>
}) {
  await requireAdmin('host', { staff: 'members' })

  const raw = await searchParams
  const status = parseStatus(raw.status)
  const type = parseType(raw.type)
  const q = raw.q
  const [tickets, counts, times] = await Promise.all([
    listTickets({ status, type, q }),
    ticketStatusCounts(),
    loadSupportTimes(),
  ])

  const openCount = (counts.open ?? 0) + (counts.in_progress ?? 0) + (counts.waiting ?? 0)

  return (
    <AdminTemplate
      title="Conversations"
      icon={LifeBuoy}
      eyebrow="People & Messages"
      description="Bug reports and support requests from members. Triage, reply, and track them to resolution."
      width="wide"
    >
      <AdminFamilyTabs page="/admin/support" />

      {/* Response times (LIVE-3746). Every time is worked out from when a ticket was filed, the first reply
          staff wrote where the member can see it, and when it was resolved. Rules: lib/ops/support-times-core.ts. */}
      <section aria-label="Response times" className="mb-6 space-y-2">
        {times ? (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <StatCard label="Open tickets" value={times.open} icon={Inbox} detail={`${times.awaitingFirstReply} with no reply yet`} href="/admin/support?status=open_all" size="sm" />
              <StatCard
                label="Oldest open ticket"
                value={times.oldestOpen ? ageWords(times.oldestOpen.hours) : 'None open'}
                icon={Hourglass}
                detail={times.oldestOpen ? `#${times.oldestOpen.ref}, since it was filed` : 'Nothing is waiting'}
                href={times.oldestOpen ? `/admin/support/${times.oldestOpen.id}` : undefined}
                size="sm"
              />
              <StatCard
                label="First reply, last 30 days"
                value={times.last30.medianFirstReplyHours === null ? 'No replies yet' : ageWords(times.last30.medianFirstReplyHours)}
                icon={Timer}
                detail={
                  times.last30.medianFirstReplyHours === null
                    ? `${times.last30.created} filed, none replied to. Last 90 days: ${times.last90.medianFirstReplyHours === null ? 'no replies yet' : ageWords(times.last90.medianFirstReplyHours)}`
                    : `The middle of ${times.last30.replied}. Slowest ${ageWords(times.last30.slowestFirstReplyHours!)}. Last 90 days: ${ageWords(times.last90.medianFirstReplyHours!)}, slowest ${ageWords(times.last90.slowestFirstReplyHours!)}`
                }
                size="sm"
              />
              <StatCard
                label="Time to resolve, last 30 days"
                value={times.last30.medianResolveHours === null ? 'None resolved' : ageWords(times.last30.medianResolveHours)}
                icon={Clock}
                detail={`The middle of ${times.last30.resolved} resolved. Last 90 days: ${times.last90.medianResolveHours === null ? 'none resolved' : `${ageWords(times.last90.medianResolveHours)} over ${times.last90.resolved}`}`}
                size="sm"
              />
              <StatCard
                label={`No reply after ${times.targetHours} hours`}
                value={times.overdue.length}
                icon={MailWarning}
                detail={times.overdue[0] ? `Longest wait: #${times.overdue[0].ref}, ${ageWords(times.overdue[0].hours)}` : `The target is a first reply within ${times.targetHours} hours`}
                href={times.overdue[0] ? `/admin/support/${times.overdue[0].id}` : undefined}
                size="sm"
              />
            </div>
            <p className="text-meta text-muted">
              A first reply is the first message staff wrote that the member can see. Internal notes and answers from Vera do not count. The {times.targetHours} hours run around the clock.
              {times.last90.closedWithoutReply > 0 && ` In the last 90 days, ${times.last90.closedWithoutReply} ${times.last90.closedWithoutReply === 1 ? 'ticket was' : 'tickets were'} closed with no reply the member could see, so ${times.last90.closedWithoutReply === 1 ? 'it is' : 'they are'} not in the first reply time.`}
            </p>
          </>
        ) : (
          <p className="text-body-sm text-muted">Response times are not available right now. The tickets below are not affected.</p>
        )}
      </section>

      <AdminSection title={`${tickets.length} ticket${tickets.length === 1 ? '' : 's'}`}>
        <FilterBar
          search="q"
          searchPlaceholder="Search tickets"
          filters={[
            {
              key: 'status',
              label: 'Status',
              defaultValue: 'open_all',
              options: STATUS_KEYS.map((key) => ({
                value: key,
                label: statusOptionLabel(key, counts, openCount),
              })),
            },
            {
              key: 'type',
              label: 'Type',
              options: TICKET_TYPES.map((value) => ({
                value,
                label: TYPE_LABELS[value],
              })),
            },
          ]}
        />
        <SupportTable
          tickets={tickets}
          empty={
            <EmptyState
              variant={status === 'all' ? 'first-use' : 'no-results'}
              title={status === 'all' ? 'No tickets yet' : 'Nothing in this view'}
              description={
                status === 'all'
                  ? 'Member bug reports and support requests will appear here.'
                  : 'Try All to see every ticket.'
              }
            />
          }
        />
      </AdminSection>
    </AdminTemplate>
  )
}
