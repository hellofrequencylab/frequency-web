import Link from 'next/link'
import { unstable_rethrow } from 'next/navigation'
import { DataTable, type ColumnDef } from '@/components/admin/data-table'
import { Banner } from '@/components/admin/status'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Field, Input } from '@/components/ui/field'
import { ProgressTrack } from '@/components/ui/progress-track'
import { SectionHeader } from '@/components/ui/section-header'
import { StatCard } from '@/components/ui/stat-card'
import { RESERVE_TEST_TARGET } from '@/lib/fifth-seat/core'
import {
  READ_CONSOLE_PATH,
  dayHasEnded,
  freezeRefusal,
  parseCutoffDay,
  parseSavedReads,
  readAtCutoff,
  type FrozenRead,
  type ReadNumbers,
  type SavedReads,
  type SeatRead,
} from '@/lib/fifth-seat/cutoff'
import { listClassedSeats, listSeatEvents, loadSavedReads, loadSeatPeople, seatPersonCard, type SeatPerson } from '@/lib/fifth-seat/reservations'
import { formatDateLong, formatTimeShort } from '@/lib/format-date'
import { HOME_TZ } from '@/lib/time/home-zone'
import { FreezeReadForm } from './cutoff-freeze'

// THE READ AT A CUT-OFF, ON THE CONSOLE (LIVE-4606). The block at the bottom of /admin/fifth-seat. The page
// is behind requireAdmin and hands over the raw `?cutoff=` value; the rules are in lib/fifth-seat/cutoff.ts.
//
// Four states in one frame:
//   no cut-off chosen   what a read is, a day to choose, and the days that are already frozen;
//   frozen              the SAVED numbers, as they were frozen. Nothing here counts them again;
//   over, not frozen    the read as it stands now, which can still move, and the one button that freezes it;
//   day still running   the count so far, marked not final, with no button.
//
// Everything that reads is in `loadRead`, and everything under it is plain markup. So the frozen read and
// the open read come out as the same tree, and the freeze form keeps its place (and what it said) when the
// page comes back frozen.

const ANCHOR = 'fifth-seat-read'
const TARGET = RESERVE_TEST_TARGET.toLocaleString('en-US')
const linkCls = 'text-text underline underline-offset-2 hover:text-primary-strong'
const subheadCls = 'text-body font-semibold text-text'

const n = (value: number) => value.toLocaleString('en-US')
/** A cut-off day in words. It is a calendar date, not a moment: read at noon UTC so no time zone moves it. */
const dayWords = (day: string) => formatDateLong(`${day}T12:00:00Z`, 'UTC')
const readHref = (day: string) => `${READ_CONSOLE_PATH}?cutoff=${day}#${ANCHOR}`
/** "1 Fifth Seat seat" or "3 Fifth Seat seats". Never a bare "seats", which could mean team seats. */
const seatsWords = (count: number) => (count === 1 ? '1 Fifth Seat seat' : `${n(count)} Fifth Seat seats`)

type People = Map<string, SeatPerson>

type ReadView =
  | { kind: 'frozen'; numbers: FrozenRead; people: People }
  | { kind: 'open'; numbers: SeatRead; people: People; ended: boolean; canFreeze: boolean }
  | { kind: 'failed' }

/**
 * Everything the block reads, for the day in the address. It never throws: a read that could not be made
 * comes back as `failed`, so one bad query shows one plain line here and leaves the rest of the Console
 * page standing. `saved` is null only when the frozen reads themselves could not be loaded.
 */
async function loadRead(day: string | null): Promise<{ saved: SavedReads | null; view: ReadView | null }> {
  let saved: SavedReads | null = null
  try {
    saved = parseSavedReads((await loadSavedReads()).value)
    if (!day) return { saved, view: null }

    // A frozen read is shown as it was saved. Nothing past this block runs for it: no log, no seats, no count.
    const frozen = saved.reads.get(day)
    if (frozen) {
      const people = await loadSeatPeople([frozen.frozenBy, ...frozen.inviters.map((row) => row.inviterId)])
      return { saved, view: { kind: 'frozen', numbers: frozen, people } }
    }

    const now = new Date()
    // The log before the seats. For a day that is over, a seat made while the two are being read is later
    // than the cut-off, and an account removed meanwhile is simply gone: neither can look like a gap.
    const log = await listSeatEvents()
    const classed = await listClassedSeats()
    let read = readAtCutoff({ day, log, seats: classed.seats, signInsRead: classed.signInsRead })
    if (read.unlogged > 0) {
      // On a day that is still running, a seat reserved between those two reads has no line in a log that
      // was read before it existed. Read the log once more before believing the gap.
      read = readAtCutoff({ day, log: await listSeatEvents(), seats: classed.seats, signInsRead: classed.signInsRead })
    }
    const people = await loadSeatPeople(read.inviters.map((row) => row.inviterId))
    return {
      saved,
      view: { kind: 'open', numbers: read, people, ended: dayHasEnded(day, now), canFreeze: freezeRefusal({ read, now, saved }) === null },
    }
  } catch (error) {
    unstable_rethrow(error)
    console.error('[fifth-seat] the read at a cut-off could not be made', error instanceof Error ? error.message : error)
    return { saved, view: { kind: 'failed' } }
  }
}

interface InviterRow {
  key: string
  name: string
  handle: string | null
  seats: number
}

const INVITER_COLUMNS: ColumnDef<InviterRow>[] = [
  {
    key: 'inviter',
    header: 'Inviter',
    render: (row) => (
      <>
        {row.name}
        {row.handle && <span className="text-muted"> @{row.handle}</span>}
      </>
    ),
  },
  { key: 'seats', header: 'Real reservations', type: 'number', render: (row) => n(row.seats) },
]

/** The numbers of a read, frozen or not: the one that counts, the ones beside it, and the real seats by inviter. */
function Numbers({ numbers, people }: { numbers: ReadNumbers; people: People }) {
  const { tally } = numbers
  const short = RESERVE_TEST_TARGET - tally.real
  const headline = `${n(tally.real)} of ${TARGET}`
  const rows: InviterRow[] = numbers.inviters.map((row) => {
    const person = people.get(row.inviterId)
    const card = person ? seatPersonCard(person) : null
    return { key: row.inviterId, name: card ? card.name : 'Account removed', handle: card ? card.handle : null, seats: row.seats }
  })
  if (tally.real > 0) rows.push({ key: 'no-link', name: 'No link', handle: null, seats: numbers.noLink })

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <StatCard
          label="Reservations by real people"
          value={headline}
          detail={short > 0 ? `The number that counts. ${n(short)} short of the line of ${TARGET}.` : `The number that counts. The line of ${TARGET} is met.`}
        />
        <ProgressTrack value={tally.real} max={RESERVE_TEST_TARGET} label={`${headline} reservations by real people`} tone={short > 0 ? 'primary' : 'success'} />
      </div>

      <div>
        <p className="mb-2 text-body-sm text-muted">Shown beside the number, never added to it:</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <StatCard size="sm" label="Staff" value={n(tally.staff)} detail="Our own team" />
          <StatCard size="sm" label="Test accounts" value={n(tally.test)} detail="Our own addresses and test addresses" />
          <StatCard size="sm" label="Unconfirmed" value={n(tally.unconfirmed)} detail="Never confirmed an email address" />
          <StatCard size="sm" label="System accounts" value={n(tally.system)} detail="Not a person" />
          <StatCard size="sm" label="Unknown" value={n(tally.unknown)} detail="No class on record" />
        </div>
      </div>

      <div>
        <h4 className={subheadCls}>By inviter</h4>
        <p className="mb-2 text-body-sm text-muted">Real reservations, by the person whose link they arrived on.</p>
        <DataTable
          caption="Real reservations at this cut-off, by inviter"
          columns={INVITER_COLUMNS}
          rows={rows}
          getRowId={(row) => row.key}
          density="compact"
          empty={
            <EmptyState
              variant="no-results"
              title="No real reservations at this cut-off"
              description="No real person held a Fifth Seat seat at the end of this day, so there is nothing to list by inviter."
            />
          }
        />
      </div>
    </div>
  )
}

/** Where a read stands: frozen for good, still able to move, or not final yet. */
function Standing({ view }: { view: Exclude<ReadView, { kind: 'failed' }> }) {
  if (view.kind === 'frozen') {
    const { frozenAt, frozenBy, unlogged } = view.numbers
    const by = view.people.get(frozenBy)
    return (
      <div className="space-y-1 text-body-sm text-muted">
        <p className="text-text">
          Frozen on {formatDateLong(frozenAt, HOME_TZ)} at {formatTimeShort(frozenAt, HOME_TZ)}, Pacific time, by{' '}
          {by ? seatPersonCard(by).name : 'an account that has since been removed'}.
        </p>
        <p>These are the numbers that were saved then. They will not change, whatever happens to an account afterwards.</p>
        {unlogged > 0 && (
          <p>
            When this read was frozen, {seatsWords(unlogged)} had no line in the log and {unlogged === 1 ? 'was' : 'were'} left out.
          </p>
        )}
      </div>
    )
  }
  if (!view.ended) {
    return (
      <div className="space-y-1 text-body-sm text-muted">
        <p className="text-text">Not final: this day has not ended in Pacific time, so this is the count so far. It can be frozen once the day is over.</p>
      </div>
    )
  }
  return (
    <div className="space-y-1 text-body-sm text-muted">
      <p className="text-text">Not frozen yet: these numbers can still move if an account&apos;s standing changes.</p>
      {view.canFreeze && <p>Freezing keeps these numbers as the answer for this day. It cannot be undone.</p>}
    </div>
  )
}

function ReadBlock({ day, unreadable, saved, view }: { day: string | null; unreadable: boolean; saved: SavedReads | null; view: ReadView | null }) {
  const frozenDays = saved ? [...saved.reads.keys()].sort().reverse() : []
  const read = view && view.kind !== 'failed' ? view : null
  return (
    <section aria-labelledby={ANCHOR} className="scroll-mt-24">
      <SectionHeader id={ANCHOR} title="Read at a cut-off" />
      <div className="space-y-6">
        <div className="space-y-2 text-body-sm text-muted">
          <p>
            Choose a day to count the Fifth Seat seats that held a place in line at the end of it, Pacific time. A reservation made after that day, or
            a seat let go after it, does not change the answer.
          </p>
          <p>Only reservations by real people count. Staff, test, system and unconfirmed accounts are shown beside the number, never inside it.</p>
          <p>
            A read can still move until someone freezes it, because an account&apos;s standing can change. A frozen read is the answer for that day for
            good.
          </p>
        </div>

        <div className="space-y-2">
          {unreadable && <p className="text-body-sm text-danger">That cut-off is not a day this page can read. Choose a day below.</p>}
          <form action={`${READ_CONSOLE_PATH}#${ANCHOR}`} method="get" className="flex flex-wrap items-end gap-3">
            <Field label="Cut-off day">
              <Input type="date" name="cutoff" defaultValue={day ?? ''} required className="w-48" />
            </Field>
            <Button type="submit" variant="secondary" size="sm">
              Show the read
            </Button>
          </form>
        </div>

        {saved && (
          <div>
            <h3 className={subheadCls}>Frozen reads</h3>
            {frozenDays.length === 0 ? (
              <p className="text-body-sm text-muted">No read has been frozen yet.</p>
            ) : (
              <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-body-sm">
                {frozenDays.map((frozenDay) => (
                  <li key={frozenDay}>
                    <Link href={readHref(frozenDay)} className={linkCls} aria-current={frozenDay === day ? 'true' : undefined}>
                      {dayWords(frozenDay)}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {saved?.damaged && (
          <Banner tone="warning" title="Some saved reads could not be read">
            A frozen read may be missing from this page. Nothing new can be frozen until that is fixed, so that nothing saved is written over.
          </Banner>
        )}

        {view?.kind === 'failed' && (
          <EmptyState
            variant="error"
            title="The read at a cut-off is not available right now"
            description="Something could not be read, so no number is shown rather than a wrong one. Nothing was changed. Try again in a minute."
          />
        )}

        {day && read && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className={subheadCls}>Read at the end of {dayWords(day)}</h3>
              {read.kind === 'frozen' ? (
                <Badge tone="success" size="sm">Frozen</Badge>
              ) : read.ended ? (
                <Badge tone="warning" size="sm">Not frozen yet</Badge>
              ) : (
                <Badge size="sm">Not final</Badge>
              )}
            </div>
            {read.kind === 'open' && !read.numbers.signInsRead && (
              <Banner tone="warning" title="The sign-in records could not be read">
                Test and unconfirmed accounts may be counted as real in the number below. A read in this state cannot be frozen. Reload the page to
                try again.
              </Banner>
            )}
            {read.kind === 'open' && read.numbers.unlogged > 0 && (
              <Banner tone="warning" title={`${seatsWords(read.numbers.unlogged)} ${read.numbers.unlogged === 1 ? 'has' : 'have'} no line in the log`}>
                The log is what says when a seat held a place, so a seat without a line is left out of this read. That should never happen. Look
                into it before this read is frozen.
              </Banner>
            )}
            <Standing view={read} />
            {/* Rendered for every read, in the same place, so it is still there to answer when the page comes back frozen. */}
            <FreezeReadForm key={day} day={day} offer={read.kind === 'open' && read.canFreeze} />
            <Numbers numbers={read.numbers} people={read.people} />
          </div>
        )}
      </div>
    </section>
  )
}

/** The read at a cut-off, on the Console page. `cutoff` is the raw `?cutoff=` value. */
export async function CutoffRead({ cutoff }: { cutoff: string | null }) {
  const day = parseCutoffDay(cutoff)
  const { saved, view } = await loadRead(day)
  return <ReadBlock day={day} unreadable={!day && Boolean(cutoff)} saved={saved} view={view} />
}
