import { Suspense } from 'react'
import { Armchair } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import { ProgressTrack } from '@/components/ui/progress-track'
import { formatDateMedium, formatTimeShort, formatWeekday } from '@/lib/format-date'
import { HOME_TZ } from '@/lib/time/home-zone'
import { cn } from '@/lib/utils'
import type { PersonClass } from '@/lib/metrics/core'
import type { FifthSeatStatus } from '@/lib/fifth-seat/core'
import { countSeatEvents, listClassedSeats, loadSeatPeople, type ClassedSeat, type SeatPerson } from '@/lib/fifth-seat/reservations'
import { fifthSeatReserveOpen } from '@/lib/fifth-seat/switch'
import { recentSeats, startedAndFinished, tallyFifthSeats, type FifthSeatTally, type StartedAndFinished } from '@/lib/fifth-seat/tally'
import { CutoffRead } from './cutoff-read'

// /admin/fifth-seat (LIVE-4603): the tally of Fifth Seat reservations, for staff. One number counts:
// confirmed, real people who hold a place in line, against the line the Reserve test reads. Everyone else
// who holds a place (staff, test accounts, system accounts, sign-ups that never confirmed an address and
// holders with no class on record) is shown beside it and never added in. Read-only.
//
// The page holds no arithmetic. Every number comes from lib/fifth-seat/tally.ts and every read from
// lib/fifth-seat/reservations.ts. Only a missing activity aggregate is optional. Other reads throw to the Console's error page
// (app/(main)/admin/error.tsx): a zero here would read as a real count.
//
// Staff eyes only. It names people and orders them by how many reserved through their link, so nothing
// on it may be reused on a page a member can open.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Fifth Seat' }

/** How many of the newest seats the list shows. */
const SEATS_SHOWN = 100
/** How far back the started-and-finished numbers look, in days. */
const STARTED_DAYS = 30

const CLASS_BADGE: Record<PersonClass | 'unknown', { label: string; tone: BadgeTone }> = {
  real: { label: 'Real', tone: 'success' },
  staff: { label: 'Staff', tone: 'neutral' },
  test: { label: 'Test', tone: 'neutral' },
  system: { label: 'System', tone: 'neutral' },
  unconfirmed: { label: 'Unconfirmed', tone: 'warning' },
  unknown: { label: 'Unknown', tone: 'warning' },
}

// `paid` and `refunded` belong to a later phase. Nothing writes them today, so neither label can show yet.
const STATUS_LABEL: Record<FifthSeatStatus, string> = {
  reserved: 'Reserved',
  released: 'Let go',
  paid: 'Paid',
  refunded: 'Refunded',
}

const num = (n: number) => n.toLocaleString('en-US')

// A by-day row is a calendar date, not a moment: read it at noon UTC so no time zone can move it to the
// day before.
const dayLabel = (day: string) => `${formatWeekday(`${day}T12:00:00Z`, 'UTC')}, ${formatDateMedium(`${day}T12:00:00Z`, 'UTC')}`
const when = (iso: string) => `${formatDateMedium(iso, HOME_TZ)}, ${formatTimeShort(iso, HOME_TZ)}`

const thCls = 'px-3 py-2 text-left text-meta font-semibold text-subtle'
const tdCls = 'px-3 py-2.5 align-top text-body-sm'
const numCls = 'text-right tabular-nums'
const rowCls = 'border-b border-border last:border-b-0'
const noteCls = 'mt-3 text-body-sm text-muted'

function Table({ caption, columns, children }: { caption: string; columns: { label: string; right?: boolean }[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface lift-1">
      <table className="w-full border-collapse">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border">
            {columns.map((column) => (
              <th key={column.label} scope="col" className={cn(thCls, column.right && 'text-right')}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

/** A person by name, for staff. A profile that is gone has no name to show. */
function Person({ person }: { person: SeatPerson | undefined }) {
  if (!person) return <span className="text-muted">Account removed</span>
  return (
    <>
      <span className="font-semibold text-text">{person.name}</span>
      <span className="block text-meta text-muted">@{person.handle}</span>
    </>
  )
}

function SwitchLine({ open }: { open: boolean }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body-sm text-text">
      {open ? <Badge tone="success">Open</Badge> : <Badge>Closed</Badge>}
      <span>
        {open
          ? 'Reservations are open. Anyone can open the Fifth Seat page and reserve.'
          : 'Reservations are closed. The Fifth Seat page opens only for staff, for a person a staff member invited and for a person who already holds a reservation.'}{' '}
        <span className="text-muted">The gate for this switch is written in docs/RUNBOOKS.md, under &quot;Fifth Seat reservations&quot;.</span>
      </span>
    </p>
  )
}

function TheNumber({ tally, signInsRead }: { tally: FifthSeatTally; signInsRead: boolean }) {
  const { target, percent, remaining, met } = tally.progress
  const reading = `${num(tally.real)} of ${num(target)}`
  return (
    <section aria-labelledby="fifth-seat-count">
      <SectionHeader id="fifth-seat-count" title="Reservations by real people" />
      <div className="space-y-3 rounded-card border border-border bg-surface p-4 lift-1 sm:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-stat-md font-semibold tabular-nums text-text">{reading}</p>
          <p className="text-body-sm tabular-nums text-muted">{percent}%</p>
        </div>
        <ProgressTrack value={tally.real} max={target} label={`Reservations by real people: ${reading}`} size="lg" tone={met ? 'success' : 'primary'} />
        <div className="space-y-1 text-body-sm text-muted">
          <p className="text-text">{met ? `${num(target)} reached.` : `${num(remaining)} more to reach ${num(target)}.`}</p>
          <p>This is the number the Reserve test reads. It counts confirmed, real people who hold a place in line, and nobody else.</p>
        </div>
        {!signInsRead && (
          <p role="status" className="rounded-card border border-warning/40 bg-warning-bg px-4 py-3 text-body-sm text-text">
            The sign-in records could not be read just now. Until they can, test accounts and accounts that never confirmed an email may be counted here as real.
          </p>
        )}
      </div>
    </section>
  )
}

function Beside({ tally }: { tally: FifthSeatTally }) {
  const { byClass, letGo } = tally
  return (
    <section aria-labelledby="fifth-seat-beside">
      <SectionHeader id="fifth-seat-beside" title="Shown beside, never counted" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard size="sm" label="Staff" value={num(byClass.staff)} detail="People on the team" />
        <StatCard size="sm" label="Test" value={num(byClass.test)} detail="Our own test addresses" />
        <StatCard size="sm" label="System" value={num(byClass.system)} detail="Accounts the platform runs" />
        <StatCard size="sm" label="Unconfirmed" value={num(byClass.unconfirmed)} detail="Never confirmed an email" />
        <StatCard size="sm" label="Unknown" value={num(byClass.unknown)} detail="No class on record" />
        <StatCard
          size="sm"
          label="Let go"
          value={num(letGo.all)}
          detail={letGo.all === 0 ? 'Nobody has let a reservation go' : `${num(letGo.real)} of them by real people`}
        />
      </div>
      <p className={noteCls}>
        Staff, test, system, unconfirmed and unknown accounts hold a place in line and are not counted. With the {num(tally.real)} counted above, that
        makes {num(tally.held)} holding a place in all. A reservation that was let go holds no place.
      </p>
    </section>
  )
}

function ByDay({ tally }: { tally: FifthSeatTally }) {
  return (
    <section aria-labelledby="fifth-seat-days" className="min-w-0">
      <SectionHeader id="fifth-seat-days" title="By day" />
      {tally.real === 0 ? (
        <p className="text-body-sm text-muted">No reservations by real people yet.</p>
      ) : (
        <>
          <Table
            caption="Reservations by real people, by the day they were made"
            columns={[{ label: 'Day' }, { label: 'Reservations', right: true }, { label: 'Total so far', right: true }]}
          >
            {tally.byDay.map((row) => (
              <tr key={row.day} className={rowCls}>
                <td className={cn(tdCls, 'whitespace-nowrap')}>{dayLabel(row.day)}</td>
                <td className={cn(tdCls, numCls)}>{num(row.reserved)}</td>
                <td className={cn(tdCls, numCls)}>{num(row.total)}</td>
              </tr>
            ))}
          </Table>
          <p className={noteCls}>
            Each day counts the reservations made that day by real people that still hold a place. Days are in Pacific time.{' '}
            {tally.everyDayListed ? 'Every day since the first reservation is listed, so a quiet day shows a zero.' : 'Days with no reservations are left out.'}
          </p>
        </>
      )}
    </section>
  )
}

function ByInviter({ tally, people }: { tally: FifthSeatTally; people: Map<string, SeatPerson> }) {
  const { count, middle } = tally.inviters
  return (
    <section aria-labelledby="fifth-seat-inviters" className="min-w-0">
      <SectionHeader id="fifth-seat-inviters" title="By inviter" />
      {tally.real === 0 ? (
        <p className="text-body-sm text-muted">No reservations by real people yet.</p>
      ) : (
        <>
          <Table caption="Reservations by real people, by whose link they came on" columns={[{ label: 'Whose link' }, { label: 'Reservations', right: true }]}>
            {tally.byInviter.map((row) => (
              <tr key={row.inviterId ?? 'no-link'} className={rowCls}>
                <td className={tdCls}>{row.inviterId ? <Person person={people.get(row.inviterId)} /> : <span className="text-text">No link</span>}</td>
                <td className={cn(tdCls, numCls)}>{num(row.seats)}</td>
              </tr>
            ))}
            <tr className="bg-surface-elevated/40 font-semibold text-text">
              <td className={tdCls}>All</td>
              <td className={cn(tdCls, numCls)}>{num(tally.real)}</td>
            </tr>
          </Table>
          <p className={noteCls}>
            {middle !== null &&
              `${num(count)} ${count === 1 ? 'person has' : 'people have'} had someone reserve through their link. The middle value among them is ${num(middle)}. `}
            Each row counts real people who hold a place and first arrived on that person&apos;s link. This order is for staff only. It is never shown to a
            member, and nobody earns anything for inviting.
          </p>
        </>
      )}
    </section>
  )
}

function Started({ flow }: { flow: StartedAndFinished | null }) {
  return (
    <section aria-labelledby="fifth-seat-started">
      <SectionHeader id="fifth-seat-started" title={`Started and finished, last ${STARTED_DAYS} days`} />
      {flow === null ? (
        <p className={noteCls} role="status">Activity counts are unavailable. Reload the page to try again.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatCard size="sm" label="Presses of Reserve" value={num(flow.presses)} detail="Recorded presses, by people who were signed in" />
            <StatCard size="sm" label="Signed-in people who pressed" value={num(flow.peoplePressed)} detail="Each person once" />
            <StatCard
              size="sm"
              label="People who reserved"
              value={num(flow.peopleReserved)}
              detail={`${num(flow.reservationsSaved)} ${flow.reservationsSaved === 1 ? 'reservation' : 'reservations'} saved`}
            />
          </div>
          <p className={noteCls}>
            For a signed-out visitor, Reserve is a plain link into joining, and that tap is not recorded. So these numbers start when a person is signed in
            and back on the page: they cannot show how many visitors left before joining. The first number is presses and the other two are people. They
            come from the activity log and include staff and test accounts, so they will not match the number at the top.
          </p>
        </>
      )}
    </section>
  )
}

function Seats({ shown, notShown, people }: { shown: ClassedSeat[]; notShown: number; people: Map<string, SeatPerson> }) {
  return (
    <section aria-labelledby="fifth-seat-seats">
      <SectionHeader id="fifth-seat-seats" title="Fifth Seat seats" />
      <p className="mb-3 text-body-sm text-muted">
        Newest first, whatever the status. The list stops at {num(SEATS_SHOWN)}.
        {notShown > 0 && ` ${num(notShown)} older Fifth Seat ${notShown === 1 ? 'seat is' : 'seats are'} not shown.`}
      </p>
      <Table
        caption="The newest Fifth Seat seats"
        columns={[{ label: 'Name' }, { label: 'Reserved (Pacific time)' }, { label: 'Whose link' }, { label: 'Class' }, { label: 'Status' }]}
      >
        {shown.map((seat) => {
          const badge = CLASS_BADGE[seat.personClass ?? 'unknown']
          return (
            <tr key={seat.id} className={rowCls}>
              <td className={tdCls}>
                <Person person={people.get(seat.profileId)} />
              </td>
              <td className={cn(tdCls, 'whitespace-nowrap')}>{when(seat.reservedAt)}</td>
              <td className={tdCls}>{seat.invitedBy ? <Person person={people.get(seat.invitedBy)} /> : <span className="text-muted">No link</span>}</td>
              <td className={tdCls}>
                <Badge tone={badge.tone} size="sm">
                  {badge.label}
                </Badge>
              </td>
              <td className={tdCls}>{STATUS_LABEL[seat.status]}</td>
            </tr>
          )
        })}
      </Table>
    </section>
  )
}

export default async function AdminFifthSeatPage({ searchParams }: { searchParams: Promise<{ cutoff?: string | string[] }> }) {
  // Site Admin and up. No staff domain is admitted: the page names people and whose link they came on.
  await requireAdmin('admin')
  const { cutoff } = await searchParams

  const [{ seats, signInsRead }, eventCounts] = await Promise.all([listClassedSeats(), countSeatEvents(STARTED_DAYS)])
  const tally = tallyFifthSeats(seats, new Date())
  const recent = recentSeats(seats, SEATS_SHOWN)
  const hasSeats = recent.shown.length > 0
  // Names for the people the page shows: the holders in the list, and everyone whose link is named.
  const people = await loadSeatPeople([
    ...recent.shown.flatMap((seat) => (seat.invitedBy ? [seat.profileId, seat.invitedBy] : [seat.profileId])),
    ...tally.byInviter.flatMap((row) => (row.inviterId ? [row.inviterId] : [])),
  ])

  return (
    <AdminTemplate
      eyebrow="Business"
      title="Fifth Seat"
      description="Reservations for the Fifth Seat: how many real people hold a place in line, by day and by whose link they came on."
      width="wide"
    >
      <div className="space-y-8">
        <SwitchLine open={fifthSeatReserveOpen()} />

        <TheNumber tally={tally} signInsRead={signInsRead} />

        {hasSeats ? (
          <>
            <Beside tally={tally} />
            <div className="grid gap-8 lg:grid-cols-2">
              <ByDay tally={tally} />
              <ByInviter tally={tally} people={people} />
            </div>
          </>
        ) : (
          <EmptyState
            variant="first-use"
            icon={Armchair}
            title="No Fifth Seat seats yet"
            description="When someone reserves, the count, the days, the links and the list show up here."
          />
        )}

        <Started flow={eventCounts === null ? null : startedAndFinished(eventCounts)} />

        {hasSeats && <Seats shown={recent.shown} notShown={recent.notShown} people={people} />}

        {/* The read at a cut-off (package FS-10). It does its own reads, so it waits on its own. */}
        <Suspense fallback={null}>
          <CutoffRead cutoff={(Array.isArray(cutoff) ? cutoff[0] : cutoff) ?? null} />
        </Suspense>
      </div>
    </AdminTemplate>
  )
}
