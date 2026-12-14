import Link from 'next/link'
import { CalendarClock, ClipboardList, Hourglass, Users } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { FilterBar } from '@/components/admin/filter-bar'
import { StatCard } from '@/components/ui/stat-card'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, Input, Textarea, labelClasses } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { formatDateShort } from '@/lib/format-date'
import { cn } from '@/lib/utils'
import { loadDecisions } from '@/lib/ops/decisions'
import {
  DECISIONS_HREF,
  DECISION_AREAS,
  DECISION_LEVELS,
  MAX_DECISION,
  MAX_DECISION_LINKS,
  MAX_TITLE,
  MAX_WHY,
  RECENT_DAYS,
  STATUS_LABEL,
  aboveAgreedLimit,
  parseDecisionFilters,
  type Decision,
} from '@/lib/ops/decisions-core'
import type { OpsPerson } from '@/lib/ops/people'
import { dollars } from '@/lib/ops/money-core'
import { reverseDecisionAction, saveDecisionAction } from './actions'

// /admin/decisions (LIVE-3746): the decision log. The COO role writes down three levels of decision; this
// is where each one is recorded so it is not lost in chat. Waiting ones come first, then what is up for
// review, then the log, newest first. Nothing is ever deleted: a decision that turned out wrong is
// reversed and both stay on the page. Site Admin and up. The rules live in lib/ops/decisions-core.ts.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Decisions' }

const COO_PAGE = '/build/governance/coo'
const linkCls = 'text-text underline underline-offset-2 hover:text-primary-strong'
const DESCRIPTION = 'What was decided, by whom, and at which level. Nothing here is ever deleted.'

// A stored day (YYYY-MM-DD) is a calendar date, not a moment: read it at noon UTC so no time zone can
// move it to the day before.
const day = (iso: string) => formatDateShort(`${iso}T12:00:00Z`, 'UTC')
const fromCents = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2))
const areaLabel = (key: string) => DECISION_AREAS.find((a) => a.key === key)?.label ?? key
const levelDef = (level: number) => DECISION_LEVELS.find((l) => l.level === level)!

const STATUS_TONE: Record<Decision['status'], BadgeTone> = { proposed: 'warning', decided: 'success', reversed: 'neutral' }

const SAVED: Record<string, { tone: 'success' | 'warning' | 'danger'; text: string }> = {
  yes: { tone: 'success', text: 'Saved.' },
  reversed: { tone: 'success', text: 'Reversed. The original decision is kept, with the reversal beside it.' },
  check: { tone: 'danger', text: 'That did not save. A decision needs a title and what was decided. One that was made also needs its date and who decided. An amount is dollars, like 500. Nothing was changed.' },
  two: { tone: 'danger', text: 'That did not save. A level 2 decision is made by two people, so tick both names. Nothing was changed.' },
  off: { tone: 'warning', text: 'The decision log is not switched on yet, so nothing was saved.' },
  gone: { tone: 'warning', text: 'That decision could not be found. Nothing was changed.' },
  locked: { tone: 'warning', text: 'That decision cannot be changed that way. A reversed decision stays as it was, and only a decision that was made can be reversed.' },
  no: { tone: 'danger', text: 'That did not save. Nothing was changed. Try again in a minute.' },
}

function who(ids: readonly string[], names: Record<string, string>): string {
  const list = ids.map((id) => names[id] ?? 'a teammate')
  return list.length === 0 ? 'nobody named' : list.length === 1 ? list[0]! : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`
}

function DecisionForm({ entry, people, today }: { entry: Decision | null; people: OpsPerson[]; today: string }) {
  const signed = new Set(entry?.decidedBy ?? [])
  const groupId = `signers-${entry?.id ?? 'new'}`
  return (
    <form action={saveDecisionAction} className="space-y-4">
      {entry && <input type="hidden" name="id" value={entry.id} />}
      <Field label="Title">
        <Input name="title" required maxLength={MAX_TITLE} defaultValue={entry?.title ?? ''} />
      </Field>
      <Field label="The decision" hint="One or two sentences. What will happen, or what will not.">
        <Textarea name="decision" required rows={2} maxLength={MAX_DECISION} defaultValue={entry?.decision ?? ''} />
      </Field>
      <Field label="Why">
        <Textarea name="why" rows={2} maxLength={MAX_WHY} defaultValue={entry?.why ?? ''} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Level" hint="The three levels are at the top of this page.">
          <Select name="level" defaultValue={String(entry?.level ?? 1)} options={DECISION_LEVELS.map((l) => ({ value: String(l.level), label: `Level ${l.level}: ${l.who}` }))} />
        </Field>
        <Field label="Area">
          <Select name="area" defaultValue={entry?.area ?? 'operations'} options={DECISION_AREAS.map((a) => ({ value: a.key, label: a.label }))} />
        </Field>
        <Field label="Where it stands">
          <Select
            name="status"
            defaultValue={entry?.status === 'decided' ? 'decided' : 'proposed'}
            options={[
              { value: 'proposed', label: 'Waiting to be decided' },
              { value: 'decided', label: 'Decided' },
            ]}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Decided on" hint="Needed once it is decided.">
          <Input type="date" name="decided_on" max={today} defaultValue={entry?.decidedOn ?? ''} />
        </Field>
        <Field label="Amount, in dollars" hint="Only when the decision spends or commits money.">
          <Input name="amount" inputMode="decimal" className="tabular-nums" defaultValue={entry?.amountCents != null ? fromCents(entry.amountCents) : ''} />
        </Field>
        <Field label="Review by" hint="Leave empty when it needs no second look.">
          <Input type="date" name="review_on" defaultValue={entry?.reviewOn ?? ''} />
        </Field>
      </div>
      {people.length > 0 ? (
        <div role="group" aria-labelledby={groupId} className="space-y-2">
          <p className={labelClasses} id={groupId}>Who decided</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {people.map((p) => (
              <Checkbox key={p.id} name="decided_by" value={p.id} defaultChecked={signed.has(p.id)} label={p.name} />
            ))}
          </div>
          <p className="text-meta text-muted">Needed once it is decided. Level 2 takes two names. For level 3, tick who brought it to the Women&apos;s Council and say in Why what the Council decided.</p>
        </div>
      ) : (
        <p className="text-body-sm text-muted">The Team could not be read just now, so nobody can be named. A decision can still be logged as waiting.</p>
      )}
      <div role="group" aria-labelledby={`links-${groupId}`} className="space-y-2">
        <p className={labelClasses} id={`links-${groupId}`}>Links</p>
        {Array.from({ length: MAX_DECISION_LINKS }, (_, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[200px_minmax(0,1fr)]">
            <Input name={`link_label_${i}`} maxLength={80} placeholder="What it is" aria-label={`Link ${i + 1}: what it is`} defaultValue={entry?.links[i]?.label ?? ''} />
            <Input name={`link_url_${i}`} maxLength={500} placeholder="https://" aria-label={`Link ${i + 1}: address`} defaultValue={entry?.links[i]?.url ?? ''} />
          </div>
        ))}
      </div>
      <Button type="submit" size="sm">{entry ? 'Save changes' : 'Log this decision'}</Button>
    </form>
  )
}

function DecisionCard({ d, names, people, today, agreed }: { d: Decision; names: Record<string, string>; people: OpsPerson[]; today: string; agreed: number | null }) {
  const level = levelDef(d.level)
  const overLimit = aboveAgreedLimit(d, agreed)
  const reviewDue = d.status === 'decided' && d.reviewOn !== null && d.reviewOn <= today
  return (
    <li className="space-y-2 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 text-body font-semibold text-text">{d.title}</h3>
        <div className="flex flex-wrap gap-1.5">
          {d.status === 'proposed' && level.needs && <Badge tone="warning" size="sm">{level.needs}</Badge>}
          {reviewDue && <Badge tone="warning" size="sm">Up for review</Badge>}
          <Badge tone="primary" size="sm">Level {d.level}</Badge>
          <Badge tone={STATUS_TONE[d.status]} size="sm">{STATUS_LABEL[d.status]}</Badge>
        </div>
      </div>
      <p className={cn('text-body-sm text-text', d.status === 'reversed' && 'line-through decoration-muted')}>{d.decision}</p>
      {d.why && <p className="text-body-sm text-muted">Why: {d.why}</p>}
      <p className="text-meta text-muted">
        {areaLabel(d.area)} · {level.who}
        {d.status !== 'proposed' && d.decidedOn && <> · Decided {day(d.decidedOn)} by {who(d.decidedBy, names)}</>}
        {d.amountCents !== null && <> · {dollars(d.amountCents)}</>}
        {d.reviewOn && d.status !== 'reversed' && <> · Review by {day(d.reviewOn)}</>}
      </p>
      {overLimit && (
        <p className="text-body-sm font-medium text-danger">
          Above the agreed limit: this is a level 2 decision. The agreed spending limit is {dollars(agreed!)}, so it needs both the COO and the Janitor.
        </p>
      )}
      {d.status === 'reversed' && d.reversedOn && (
        <p className="rounded-card border border-border bg-surface-elevated/40 p-3 text-body-sm text-text">
          Reversed {day(d.reversedOn)}{d.reversedBy ? ` by ${names[d.reversedBy] ?? 'a teammate'}` : ''}. {d.reversalNote}
        </p>
      )}
      {d.links.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-body-sm">
          {d.links.map((l) => (
            <li key={l.url}><Link href={l.url} className={linkCls}>{l.label}</Link></li>
          ))}
        </ul>
      )}
      {d.status !== 'reversed' && (
        <details>
          <summary className="cursor-pointer text-body-sm text-text underline underline-offset-2">{d.status === 'proposed' ? 'Decide or change' : 'Change'}</summary>
          <div className="mt-3"><DecisionForm entry={d} people={people} today={today} /></div>
        </details>
      )}
      {d.status === 'decided' && (
        <details>
          <summary className="cursor-pointer text-body-sm text-text underline underline-offset-2">Reverse this decision</summary>
          <form action={reverseDecisionAction} className="mt-3 grid gap-3 sm:grid-cols-[170px_minmax(0,1fr)_auto] sm:items-end">
            <input type="hidden" name="id" value={d.id} />
            <Field label="Reversed on">
              <Input type="date" name="reversed_on" required max={today} defaultValue={today} />
            </Field>
            <Field label="Why it was reversed">
              <Input name="note" required maxLength={MAX_DECISION} />
            </Field>
            <Button type="submit" size="sm" variant="secondary">Reverse</Button>
          </form>
          <p className="mt-2 text-meta text-muted">The decision stays in the log as it was, marked reversed, with this reason beside it.</p>
        </details>
      )}
    </li>
  )
}

function List({ items, ...rest }: { items: Decision[]; names: Record<string, string>; people: OpsPerson[]; today: string; agreed: number | null }) {
  return (
    <ul className="divide-y divide-border rounded-card border border-border bg-surface lift-1">
      {items.map((d) => <DecisionCard key={d.id} d={d} {...rest} />)}
    </ul>
  )
}

export default async function AdminDecisionsPage({ searchParams }: { searchParams: Promise<{ level?: string; area?: string; status?: string; saved?: string }> }) {
  await requireAdmin('admin')
  const query = await searchParams
  const filters = parseDecisionFilters(query)
  const view = await loadDecisions(filters)
  const saved = query.saved ? SAVED[query.saved] : undefined
  const on = view.storage === 'on'
  const filtered = filters.level !== null || filters.area !== null || filters.status !== null
  const shared = { names: view.names, people: view.people, today: view.today, agreed: view.agreedLimitCents }
  const count = (n: number) => (on ? String(n) : 'Not available')

  return (
    <AdminTemplate eyebrow="Business" title="Decisions" description={DESCRIPTION} width="wide">
      <div className="space-y-8">
        {saved && (
          <p role="status" className={cn('rounded-card border border-border bg-surface p-3 text-body-sm', saved.tone === 'success' ? 'text-success' : saved.tone === 'warning' ? 'text-warning' : 'text-danger')}>
            {saved.text}
          </p>
        )}

        <section aria-labelledby="decisions-levels">
          <SectionHeader id="decisions-levels" title="Who decides what" />
          <div className="grid gap-4 md:grid-cols-3">
            {DECISION_LEVELS.map((l) => (
              <article key={l.level} className="space-y-2 rounded-card border border-border bg-surface p-4 lift-1 sm:p-5">
                <p className="text-meta text-muted">Level {l.level}</p>
                <h3 className="text-card-title font-semibold text-text">{l.who}</h3>
                <p className="text-body-sm text-muted">{l.rule}</p>
              </article>
            ))}
          </div>
          <p className="mt-3 text-body-sm text-muted">
            {view.agreedLimitCents !== null ? (
              <>The agreed spending limit is {dollars(view.agreedLimitCents)}. Spending above it is level 2. </>
            ) : view.limitKnown ? (
              <>No spending limit is agreed yet, so no amount can be checked against it. </>
            ) : (
              <>The agreed spending limit could not be read just now, so amounts are not checked against it. </>
            )}
            It is set on <Link href="/admin/budget#budget-limits" className={linkCls}>Budget</Link>. The Janitor has the final say on brand and product, and the COO on how operations run.
          </p>
        </section>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Waiting to be decided" value={count(view.waiting)} icon={Hourglass} detail="Proposed and not yet decided" href="#decisions-waiting" />
          <StatCard label="Need more than one person" value={count(view.waitingLevel2Plus)} icon={Users} detail="Waiting, at level 2 or 3" href="#decisions-waiting" />
          <StatCard label={`Decided in the last ${RECENT_DAYS} days`} value={count(view.decided30d)} icon={ClipboardList} detail="Counting any reversed since" href="#decisions-log" />
          <StatCard label="Up for review" value={count(view.upForReview)} icon={CalendarClock} detail="Decided, and the review-by date has come" href="#decisions-review" />
        </div>

        {view.storage === 'off' && (
          <p className="rounded-card border border-border bg-surface p-3 text-body-sm text-muted">
            The decision log is not switched on yet. The three levels above are live today. The place to keep decisions is built and waiting to be turned on, so nothing can be logged for now.
          </p>
        )}
        {view.storage === 'error' && (
          <EmptyState variant="error" icon={ClipboardList} title="The decision log is not available right now" description="It could not be read, so no decisions are shown. Nothing has been lost. Try again in a minute." />
        )}

        {on && (
          <>
            <section aria-labelledby="decisions-waiting" className="scroll-mt-24">
              <SectionHeader id="decisions-waiting" title="Waiting to be decided" count={view.waiting} />
              {view.waitingList.length === 0 ? (
                <p className="text-body-sm text-muted">Nothing is waiting on a decision.</p>
              ) : (
                <List items={view.waitingList} {...shared} />
              )}
            </section>

            <section aria-labelledby="decisions-review" className="scroll-mt-24">
              <SectionHeader id="decisions-review" title="Up for review" count={view.upForReview} />
              {view.reviewList.length === 0 ? (
                <p className="text-body-sm text-muted">No decision has reached its review-by date.</p>
              ) : (
                <List items={view.reviewList} {...shared} />
              )}
            </section>

            <section aria-labelledby="decisions-log" className="scroll-mt-24">
              <SectionHeader id="decisions-log" title={filters.status === 'proposed' ? 'Waiting, filtered' : 'Decided'} count={view.log.length} />
              <div className="mb-3">
                <FilterBar
                  filters={[
                    { key: 'level', label: 'Level', options: DECISION_LEVELS.map((l) => ({ value: String(l.level), label: `Level ${l.level}` })) },
                    { key: 'area', label: 'Area', options: DECISION_AREAS.map((a) => ({ value: a.key, label: a.label })) },
                    { key: 'status', label: 'Status', options: (['decided', 'reversed', 'proposed'] as const).map((s) => ({ value: s, label: STATUS_LABEL[s] })) },
                  ]}
                />
              </div>
              {view.log.length === 0 ? (
                view.total === 0 ? (
                  <EmptyState variant="first-use" icon={ClipboardList} title="No decisions logged yet" description="Log the next one below, so it is here when someone asks what was decided and why." />
                ) : (
                  <p className="text-body-sm text-muted">
                    {filtered ? <>No decision matches these filters. <Link href={DECISIONS_HREF} className={linkCls}>Clear the filters</Link>.</> : 'Nothing has been decided yet.'}
                  </p>
                )
              ) : (
                <List items={view.log} {...shared} />
              )}
              <p className="mt-2 text-meta text-muted">Newest first. With no status filter this shows everything that was decided, reversed or not.</p>
            </section>

            <section aria-labelledby="decisions-add" className="scroll-mt-24">
              <SectionHeader id="decisions-add" title="Log a decision" />
              <div className="rounded-card border border-dashed border-border p-4">
                <DecisionForm entry={null} people={view.people} today={view.today} />
              </div>
            </section>
          </>
        )}

        <section aria-labelledby="decisions-rules">
          <SectionHeader id="decisions-rules" title="How this page works" />
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-muted">
            <li>
              The three levels come from the Chief Operating Officer role. See <Link href={COO_PAGE} className={linkCls}>the Chief Operating Officer page</Link>, under Decision rights.
            </li>
            <li>A decision is never deleted. Reversing one keeps the original and records the date, who reversed it and why. A reversed decision can no longer be changed.</li>
            <li>A level 2 decision cannot be marked decided with one name: it takes two.</li>
            <li>
              A level 1 decision with an amount above the agreed spending limit is marked as a level 2 decision. The limit is read from <Link href="/admin/budget" className={linkCls}>Budget</Link> and is not changed here.
            </li>
            <li>Up for review means the decision stands and its review-by date has come. Change the date, or reverse the decision, to clear it.</li>
            <li>When the log cannot be read the counts say not available. They are never shown as 0.</li>
            <li>Dates are Pacific time. Every change here is written to the audit log with who made it and what changed.</li>
          </ul>
        </section>
      </div>
    </AdminTemplate>
  )
}
