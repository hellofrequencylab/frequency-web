import Link from 'next/link'
import { ArrowLeft, ArrowRight, CalendarCheck, CalendarClock, CircleDollarSign, ClipboardList, Target, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { StatCard, type StatDelta } from '@/components/ui/stat-card'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button, buttonClasses } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, Input, Textarea, labelClasses } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { formatDateShort } from '@/lib/format-date'
import { HOME_TZ } from '@/lib/time/home-zone'
import { cn } from '@/lib/utils'
import { loadCheckIn, type CheckInPage, type CheckInPerson } from '@/lib/ops/check-in'
import {
  CHECK_IN_HREF,
  MAX_ITEM_CHARS,
  MAX_NOTES_CHARS,
  NEW_ITEM_ROWS,
  addDays,
  dayKey,
  headlineDelta,
  headlineStats,
  headlineValue,
  isOverdue,
  weekLabel,
  type ActionItem,
  type AgendaSection,
  type SnapshotKey,
} from '@/lib/ops/check-in-core'
import { saveCheckInAction } from './actions'

// /admin/check-in (LIVE-3743): the page the COO and the Janitor open together every week. The agenda writes
// itself from the numbers, so the meeting starts on facts; the record of the meeting (priorities, blockers,
// what gets built next, action items, notes) is saved per week with that week's headline numbers frozen
// beside it. Staff-only. The rules live in lib/ops/check-in-core.ts; the reads in lib/ops/check-in.ts.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Weekly check-in' }

const ICONS: Record<SnapshotKey, LucideIcon> = {
  mrrCents: CircleDollarSign,
  payingCount: Users,
  weeklyHosts: Target,
  newAccounts: UserPlus,
  rsvps: CalendarCheck,
}

const STAT_HREF: Record<SnapshotKey, string> = {
  mrrCents: '/admin/money',
  payingCount: '/admin/money',
  weeklyHosts: '/admin/hosts',
  newAccounts: '/admin/activity?show=people',
  rsvps: '/admin/activity?show=people',
}

const weekHref = (week: string, current: string) => (week === current ? CHECK_IN_HREF : `${CHECK_IN_HREF}?week=${week}`)
const shortDay = (day: string) => formatDateShort(`${day}T12:00:00Z`, 'UTC')
const linkCls = 'text-meta text-muted underline-offset-2 hover:text-text hover:underline'

const SAVED: Record<string, { tone: 'success' | 'warning' | 'danger'; text: string }> = {
  yes: { tone: 'success', text: 'Saved. The headline numbers for this week are kept with it.' },
  off: { tone: 'warning', text: 'Saving check-ins is not switched on yet, so nothing was saved.' },
  no: { tone: 'danger', text: 'That did not save. Nothing was changed. Try again in a minute.' },
}

function AgendaBlock({ section }: { section: AgendaSection }) {
  return (
    <li className="rounded-card border border-border bg-surface p-4 lift-1">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={section.href} className="text-body font-bold text-text underline-offset-2 hover:underline">
          {section.title}
        </Link>
        {section.state === 'flagged' && <Badge tone="warning" size="sm">Talk about this</Badge>}
        {section.state === 'unavailable' && <Badge tone="danger" size="sm">Not available</Badge>}
      </div>
      {section.state === 'unavailable' && <p className="mt-2 text-body-sm text-muted">Not available right now. Open the page to check it by hand.</p>}
      {section.state === 'quiet' && <p className="mt-2 text-body-sm text-muted">Nothing flagged.</p>}
      {section.items.length > 0 && (
        <ul className="mt-2 space-y-2">
          {section.items.map((item) => (
            <li key={item.sentence} className="flex items-start gap-3">
              <Badge tone={item.tone === 'flag' ? 'warning' : 'neutral'} size="sm" className="mt-0.5 shrink-0 tabular-nums">
                {item.value}
              </Badge>
              <Link href={item.href} className="text-body-sm text-text underline-offset-2 hover:underline">
                {item.sentence}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {section.missing.length > 0 && <p className="mt-2 text-meta text-muted">Could not be read: {section.missing.join(', ')}.</p>}
    </li>
  )
}

function ItemRow({ item, people, carried, today }: { item: ActionItem; people: CheckInPerson[]; carried: boolean; today: string }) {
  // Someone who has left the list still shows as the owner, so saving never drops them by accident.
  const owners = item.ownerId && !people.some((p) => p.id === item.ownerId) ? [...people, { id: item.ownerId, name: 'Someone no longer on the list' }] : people
  return (
    <li className="grid gap-2 rounded-card border border-border bg-surface p-3 sm:grid-cols-[auto_minmax(0,1fr)_180px_160px] sm:items-center">
      <input type="hidden" name="item_id" value={item.id} />
      <Checkbox name={`done_${item.id}`} defaultChecked={!!item.doneAt} aria-label={`Done: ${item.body}`} />
      <div className="min-w-0">
        <Input name={`body_${item.id}`} defaultValue={item.body} maxLength={MAX_ITEM_CHARS} aria-label="Action item" />
        {(carried || isOverdue(item, today)) && (
          <p className="mt-1 flex flex-wrap gap-2 text-meta text-muted">
            {carried && <span>Carried over from the week of {shortDay(item.weekStart)}</span>}
            {isOverdue(item, today) && <Badge tone="danger" size="sm">Past due</Badge>}
          </p>
        )}
      </div>
      <Select name={`owner_${item.id}`} defaultValue={item.ownerId ?? ''} emptyLabel="No owner" aria-label="Owner" options={owners.map((p) => ({ value: p.id, label: p.name }))} />
      <Input type="date" name={`due_${item.id}`} defaultValue={item.dueOn ?? ''} aria-label="Due date" />
    </li>
  )
}

function MeetingRecord({ page, today }: { page: CheckInPage; today: string }) {
  const r = page.record
  const carried = new Set(page.carriedIds)
  const there = new Set(r?.attendeeIds ?? [])
  return (
    <form action={saveCheckInAction} className="space-y-6">
      <input type="hidden" name="week" value={page.weekStart} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Field label="Priorities this week" hint="One on each line.">
          <Textarea name="priorities" rows={5} defaultValue={r?.priorities.join('\n') ?? ''} />
        </Field>
        <Field label="Blockers" hint="One on each line.">
          <Textarea name="blockers" rows={5} defaultValue={r?.blockers.join('\n') ?? ''} />
        </Field>
        <Field label="What gets built next" hint="One on each line.">
          <Textarea name="build_next" rows={5} defaultValue={r?.buildNext.join('\n') ?? ''} />
        </Field>
      </div>

      <div id="action-items" className="scroll-mt-24 space-y-2">
        <p className={labelClasses} id="action-items-label">Action items</p>
        <ul className="space-y-2" aria-labelledby="action-items-label">
          {page.items.map((item) => (
            <ItemRow key={item.id} item={item} people={page.people} carried={carried.has(item.id)} today={today} />
          ))}
          {Array.from({ length: NEW_ITEM_ROWS }, (_, i) => (
            <li key={`new-${i}`} className="grid gap-2 rounded-card border border-dashed border-border p-3 sm:grid-cols-[minmax(0,1fr)_180px_160px] sm:items-center">
              <Input name="new_body" maxLength={MAX_ITEM_CHARS} placeholder="New action item" aria-label="New action item" />
              <Select name="new_owner" defaultValue="" emptyLabel="No owner" aria-label="Owner" options={page.people.map((p) => ({ value: p.id, label: p.name }))} />
              <Input type="date" name="new_due" aria-label="Due date" />
            </li>
          ))}
        </ul>
        <p className="text-meta text-muted">
          Tick the box when an item is done. Clear its text to remove it. Save to get {NEW_ITEM_ROWS} more empty rows.
        </p>
      </div>

      <Field label="Notes">
        <Textarea name="notes" rows={5} maxLength={MAX_NOTES_CHARS} defaultValue={r?.notes ?? ''} />
      </Field>

      {page.people.length > 0 && (
        <div role="group" aria-labelledby="who-was-there" className="space-y-2">
          <p className={labelClasses} id="who-was-there">Who was there</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {page.people.map((p) => (
              <Checkbox key={p.id} name="attendee" value={p.id} defaultChecked={there.has(p.id)} label={p.name} />
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit">Save check-in</Button>
        <p className="text-meta text-muted">
          {page.isCurrent
            ? 'Saving also keeps today’s headline numbers with this week, so later you can see what was true now.'
            : 'This is a past week. Its headline numbers stay as they were saved.'}
          {r?.updatedAt ? ` Last saved ${formatDateShort(r.updatedAt, HOME_TZ)}.` : ''}
        </p>
      </div>
    </form>
  )
}

export default async function AdminCheckInPage({ searchParams }: { searchParams: Promise<{ week?: string; saved?: string }> }) {
  // Site Admin and up: the COO and the Janitor.
  await requireAdmin('admin')
  const query = await searchParams
  const page = await loadCheckIn(query.week)
  const today = dayKey(new Date(page.generatedAt))
  const saved = query.saved ? SAVED[query.saved] : undefined
  const stats = headlineStats(page.headline, page.previous)
  const earlier = addDays(page.weekStart, -7)
  const later = addDays(page.weekStart, 7)
  const agenda = page.agenda

  return (
    <AdminTemplate
      eyebrow="Business"
      title="Weekly check-in"
      description="The weekly meeting on priorities, blockers and what gets built next. The agenda comes from the numbers, so the meeting starts on facts."
      width="wide"
    >
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-body font-bold text-text">{weekLabel(page.weekStart)}</p>
            <p className="text-meta text-muted">{page.isCurrent ? 'This week, Monday to Sunday, Pacific time.' : 'A past week.'}</p>
          </div>
          <nav aria-label="Weeks" className="flex flex-wrap items-center gap-2">
            <Link href={weekHref(earlier, page.currentWeek)} className={buttonClasses('secondary', 'sm')}>
              <ArrowLeft aria-hidden className="size-4" /> Week before
            </Link>
            {!page.isCurrent && (
              <>
                <Link href={weekHref(later, page.currentWeek)} className={buttonClasses('secondary', 'sm')}>
                  Week after <ArrowRight aria-hidden className="size-4" />
                </Link>
                <Link href={CHECK_IN_HREF} className={buttonClasses('secondary', 'sm')}>This week</Link>
              </>
            )}
          </nav>
        </div>

        {saved && (
          <p role="status" className={cn('rounded-card border border-border bg-surface p-3 text-body-sm', saved.tone === 'success' ? 'text-success' : saved.tone === 'warning' ? 'text-warning' : 'text-danger')}>
            {saved.text}
          </p>
        )}

        <section aria-labelledby="checkin-numbers">
          <SectionHeader id="checkin-numbers" title={page.isCurrent ? 'The numbers today' : 'The numbers that week'} />
          {page.headline ? (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                {stats.map((s) => {
                  const delta: StatDelta | undefined =
                    s.delta === null ? undefined : { label: headlineDelta(s.key, s.delta), trend: s.delta > 0 ? 'up' : s.delta < 0 ? 'down' : 'flat' }
                  return <StatCard key={s.key} label={s.label} value={headlineValue(s.key, s.value)} icon={ICONS[s.key]} delta={delta} href={STAT_HREF[s.key]} />
                })}
              </div>
              <p className="mt-2 text-meta text-muted">
                {page.previousWeek
                  ? `The change is since the check-in saved for the week of ${shortDay(page.previousWeek)}.`
                  : 'No earlier check-in is saved yet, so there is no change to show.'}
              </p>
            </>
          ) : (
            <p className="text-body-sm text-muted">No numbers were saved with this week.</p>
          )}
        </section>

        {agenda && (
          <section aria-labelledby="checkin-agenda">
            <SectionHeader id="checkin-agenda" title="The agenda" count={agenda.agendaCount} />
            <p className="mb-3 text-body-sm text-muted">
              {agenda.flaggedCount === 0
                ? 'Nothing is flagged this week.'
                : `${agenda.flaggedCount} ${agenda.flaggedCount === 1 ? 'thing needs' : 'things need'} talking about, the most pressing first.`}{' '}
              Every line opens the page behind it.
            </p>
            <ul className="grid gap-3 lg:grid-cols-2">
              {agenda.sections.map((section) => (
                <AgendaBlock key={section.area} section={section} />
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="checkin-record">
          <SectionHeader id="checkin-record" title="The record of the meeting" />
          {page.storage === 'off' ? (
            <EmptyState
              variant="first-use"
              icon={ClipboardList}
              title="Saving check-ins is not switched on yet"
              description="The agenda above works today. The place to keep each week's priorities, blockers and action items is built and waiting to be turned on."
            />
          ) : page.storage === 'error' ? (
            <EmptyState
              variant="error"
              icon={ClipboardList}
              title="The saved check-ins are not available right now"
              description="They could not be read, so the form is hidden to keep anything from being overwritten. Try again in a minute."
            />
          ) : (
            <MeetingRecord page={page} today={today} />
          )}
        </section>

        {page.storage === 'on' && (
          <section aria-labelledby="checkin-past">
            <SectionHeader id="checkin-past" title="Past check-ins" count={page.past.length} />
            {page.past.length === 0 ? (
              <EmptyState variant="first-use" icon={CalendarClock} title="No check-ins saved yet" description="Save this week's check-in and it shows up here, with its action items." />
            ) : (
              <ul className="divide-y divide-border rounded-card border border-border bg-surface lift-1">
                {page.past.map((p) => (
                  <li key={p.weekStart} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                    <Link href={weekHref(p.weekStart, page.currentWeek)} className="text-body-sm font-semibold text-text underline-offset-2 hover:underline">
                      {weekLabel(p.weekStart)}
                    </Link>
                    <span className="text-meta text-muted">
                      {p.attendees.length > 0 ? `${p.attendees.join(', ')} · ` : ''}
                      {p.open + p.done === 0 ? 'No action items' : `${p.open} open, ${p.done} done`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section aria-labelledby="checkin-rules">
          <SectionHeader id="checkin-rules" title="How this is put together" />
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-muted">
            <li>A week runs Monday to Sunday, Pacific time. The agenda is only built for the week it is now, because last week&apos;s numbers cannot be rebuilt.</li>
            <li>A line shows up on the agenda only when something needs saying. An area with nothing to say reads &quot;Nothing flagged&quot;.</li>
            <li>
              Each area comes from its own page: <Link href="/admin/money" className={linkCls}>Money</Link>, <Link href="/admin/hosts" className={linkCls}>Host health</Link>,{' '}
              <Link href="/admin/activity" className={linkCls}>Activity</Link>, <Link href="/admin/crm/pipeline" className={linkCls}>Deals</Link>,{' '}
              <Link href="/admin/support" className={linkCls}>Support</Link>, <Link href="/admin/site-watch" className={linkCls}>Site Watch</Link> and{' '}
              <Link href="/admin/team" className={linkCls}>Team</Link>.
            </li>
            <li>&quot;The last 7 days&quot; is counted back from now and compared with the 7 days before. New accounts leave out system accounts. An RSVP is someone marked as going.</li>
            <li>Follow-ups are the open ones on Frequency&apos;s own Deals that are due today or earlier. Walkthroughs are the bookings that start this week and are not cancelled.</li>
            <li>Saving this week keeps the five headline numbers with it. The change shown on each is against the last saved check-in before it.</li>
          </ul>
        </section>
      </div>
    </AdminTemplate>
  )
}
