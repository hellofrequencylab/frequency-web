import Link from 'next/link'
import { CalendarClock, CircleDollarSign, FileText, HandCoins, Hourglass, Landmark, Plus } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button, buttonClasses } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, Input, Textarea, labelClasses } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { formatDateMedium } from '@/lib/format-date'
import { cn } from '@/lib/utils'
import { dollars } from '@/lib/ops/goals-core'
import { loadGrants, type GrantsView } from '@/lib/ops/grants'
import {
  DEADLINE_HORIZON_DAYS,
  DEADLINE_LABEL,
  DUE_SOON_DAYS,
  ENTITY_LABEL,
  GRANTS_HREF,
  GRANT_STAGES,
  KIND_LABEL,
  MAX_GRANT_NOTE,
  MAX_LINKS,
  MAX_REPORTS,
  groupByStage,
  isGrantKind,
  type GrantDeadline,
  type GrantKind,
  type GrantRow,
} from '@/lib/ops/grants-core'
import { saveGrantAction } from './actions'

// /admin/grants (LIVE-3745): the grants and sponsorship pipeline behind year-one goal 4, a first grant or
// sponsorship of $25,000 or more. Each grant and each sponsorship is a Deal on Frequency's own pipeline, so
// it also shows on the Pipeline board and its follow-ups land on Today. This page adds what a Deal lacks:
// the funder, the lane's own stages, deadlines, report dates and the amount awarded. Site Admin and up, the
// same gate as the Pipeline board. The rules live in lib/ops/grants-core.ts.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Grants and sponsors' }

const GOALS_PAGE = '/admin/goals'
const PIPELINE_PAGE = '/admin/crm/pipeline'
const linkCls = 'text-text underline underline-offset-2 hover:text-primary-strong'
const addHref = (kind: GrantKind) => `${GRANTS_HREF}?add=${kind}#grant-form`

// A stored day (YYYY-MM-DD) is a calendar date, not a moment: read it at noon UTC so no time zone can
// move it to the day before.
const day = (iso: string) => formatDateMedium(`${iso}T12:00:00Z`, 'UTC')
const fromCents = (cents: number | null) => (cents === null ? '' : cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2))

const SAVED: Record<string, { tone: 'success' | 'warning' | 'danger'; text: string }> = {
  yes: { tone: 'success', text: 'Saved.' },
  off: { tone: 'warning', text: 'Saved as a Deal: the name, the amount asked for, the deadline and whether it is open, won or lost. The other details are not switched on yet, so they were not saved.' },
  part: { tone: 'warning', text: 'The Deal was saved, but part of it did not save. Open it again and check each field.' },
  check: { tone: 'danger', text: 'That did not save. Check the name, the amounts (dollars, like 25000), the dates and the links (they start with https://). Nothing was changed.' },
  no: { tone: 'danger', text: 'That did not save. Nothing was changed. Try again in a minute.' },
}

function AddButtons() {
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild size="sm" variant="primary">
        <Link href={addHref('grant')}><Plus className="h-4 w-4" aria-hidden /> Add a grant</Link>
      </Button>
      <Button asChild size="sm" variant="secondary">
        <Link href={addHref('sponsorship')}><Plus className="h-4 w-4" aria-hidden /> Add a sponsor</Link>
      </Button>
    </div>
  )
}

function wonOverLine(view: GrantsView): string {
  const w = view.wonOver
  if (w.kind === 'year_one') return `Counted over year one, ${day(w.start)} to ${day(w.end)}`
  if (w.kind === 'not_started') return `Year one starts ${day(w.start)}, so this is everything won so far`
  if (w.kind === 'unreadable') return 'The year one dates could not be read, so this is everything won so far'
  return 'Year one has no start date yet, so this is everything won so far'
}

function GrantLine({ row }: { row: GrantRow }) {
  const d = row.details
  const facts = [
    d.funder,
    row.requestedCents > 0 ? `Asked for ${dollars(row.requestedCents)}` : 'No amount yet',
    row.wonCents !== null && d.awardedCents !== null ? `Awarded ${dollars(d.awardedCents)}` : null,
    row.deadline && row.stage.kind === 'open' ? `${DEADLINE_LABEL[row.kind]} ${day(row.deadline)}` : null,
    row.stage.pending && d.decisionExpected ? `Decision expected ${day(d.decisionExpected)}` : null,
    d.restricted === null ? null : d.restricted ? 'Restricted' : 'Unrestricted',
    d.entity ? ENTITY_LABEL[d.entity] : null,
  ].filter((f): f is string => !!f)
  const openReports = row.stage.kind === 'won' ? d.reports.filter((r) => !r.done) : []
  return (
    <li className="rounded-card border border-border bg-surface p-3 lift-1 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={row.href} className="block truncate text-body font-semibold text-text underline-offset-2 hover:underline">
            {row.title}
          </Link>
          <p className="mt-0.5 text-body-sm text-muted">{facts.join(' · ')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {row.late.map((l) => <Badge key={l} tone="danger" size="sm">{l}</Badge>)}
          <Link href={`${GRANTS_HREF}?edit=${row.id}#grant-form`} className="text-meta text-muted underline-offset-2 hover:text-text hover:underline">Edit details</Link>
        </div>
      </div>
      <p className="mt-2 text-body-sm text-muted">
        Next step:{' '}
        {row.nextStep ? (
          <span className={row.nextStep.overdue ? 'text-danger' : 'text-text'}>
            {row.nextStep.title}
            {row.nextStep.dueOn ? `, due ${day(row.nextStep.dueOn)}` : ''}
          </span>
        ) : (
          <Link href={row.href} className={linkCls}>none yet, add a follow-up on the Deal</Link>
        )}
      </p>
      {openReports.length > 0 && <p className="mt-1 text-body-sm text-muted">Reports due: {openReports.map((r) => day(r.due)).join(', ')}</p>}
      {d.links.length > 0 && (
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-body-sm">
          {d.links.map((l) =>
            l.url.startsWith('/') ? (
              <Link key={l.url} href={l.url} className={linkCls}>{l.label}</Link>
            ) : (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className={linkCls}>{l.label}</a>
            ),
          )}
        </p>
      )}
      {d.note && <p className="mt-1 text-body-sm text-muted">Note: {d.note}</p>}
    </li>
  )
}

function Lane({ kind, rows, title, id }: { kind: GrantKind; rows: readonly GrantRow[]; title: string; id: string }) {
  const mine = rows.filter((r) => r.kind === kind)
  return (
    <section aria-labelledby={id} className="scroll-mt-24">
      <SectionHeader id={id} title={title} />
      {mine.length === 0 ? (
        <p className="text-body-sm text-muted">
          {kind === 'grant' ? 'No grants are tracked yet.' : 'No sponsors are tracked yet.'}{' '}
          <Link href={addHref(kind)} className={linkCls}>{kind === 'grant' ? 'Add a grant' : 'Add a sponsor'}</Link>
        </p>
      ) : (
        <div className="space-y-5">
          {groupByStage(mine, kind)
            .filter((g) => g.rows.length > 0)
            .map((g) => (
              <div key={g.stage.id}>
                <h3 className="mb-2 flex items-center gap-2 text-body-sm font-semibold text-text">
                  {g.stage.label}
                  <Badge size="sm" tone={g.stage.kind === 'won' ? 'success' : g.stage.kind === 'lost' ? 'neutral' : 'primary'} className="tabular-nums">{g.rows.length}</Badge>
                </h3>
                <ul className="space-y-2">
                  {g.rows.map((row) => <GrantLine key={row.id} row={row} />)}
                </ul>
              </div>
            ))}
        </div>
      )}
    </section>
  )
}

function DeadlineLine({ d }: { d: GrantDeadline }) {
  const when = d.daysAway < 0 ? `${-d.daysAway} ${d.daysAway === -1 ? 'day' : 'days'} ago` : d.daysAway === 0 ? 'Today' : `In ${d.daysAway} ${d.daysAway === 1 ? 'day' : 'days'}`
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-card border border-border bg-surface p-3">
      <p className="min-w-0 text-body-sm text-text">
        <span className="font-semibold tabular-nums">{day(d.date)}</span>
        <span className="text-muted"> · {d.label} · </span>
        <Link href={d.href} className="underline-offset-2 hover:underline">{d.title}</Link>
      </p>
      <Badge size="sm" tone={d.daysAway < 0 ? 'danger' : d.daysAway <= 14 ? 'warning' : 'neutral'} className="tabular-nums">{when}</Badge>
    </li>
  )
}

function GrantForm({ kind, row, detailsOn }: { kind: GrantKind; row: GrantRow | null; detailsOn: boolean }) {
  const isGrant = kind === 'grant'
  const d = row?.details
  const reports = Array.from({ length: MAX_REPORTS }, (_, i) => d?.reports[i] ?? null)
  const links = Array.from({ length: MAX_LINKS }, (_, i) => d?.links[i] ?? null)
  const heading = row ? `Edit ${row.title}` : isGrant ? 'Add a grant' : 'Add a sponsor'
  return (
    <section id="grant-form" aria-labelledby="grant-form-title" className="scroll-mt-24 rounded-card border border-border bg-surface p-4 sm:p-5">
      <SectionHeader id="grant-form-title" title={heading} />
      <p className="mb-4 text-body-sm text-muted">
        This is saved as a Deal in the {isGrant ? 'Grants' : 'Sponsors'} lane of the <Link href={PIPELINE_PAGE} className={linkCls}>Pipeline</Link>, so follow-ups on it show on Today.
        {!detailsOn && ' Only the name, the amount asked for, the deadline and the stage can be saved right now. The other fields are not switched on yet.'}
      </p>
      <form action={saveGrantAction} className="space-y-5">
        <input type="hidden" name="deal_id" value={row?.id ?? ''} />
        <input type="hidden" name="kind" value={kind} />
        <div className="grid gap-4 md:grid-cols-2">
          <Field label={isGrant ? 'Program name' : 'Sponsor or sponsorship name'}>
            <Input name="title" required maxLength={160} defaultValue={row?.title ?? ''} />
          </Field>
          <Field label={isGrant ? 'Funder' : 'Organization'} hint={isGrant ? 'The foundation or agency that gives the grant.' : 'The company or person behind it.'}>
            <Input name="funder" maxLength={160} defaultValue={d?.funder ?? ''} />
          </Field>
          <Field label="Stage">
            <Select name="stage" defaultValue={row?.stage.id ?? GRANT_STAGES[kind][0]!.id} options={GRANT_STAGES[kind].map((s) => ({ value: s.id, label: s.label }))} />
          </Field>
          <Field label="Amount asked for, in dollars">
            <Input name="requested" inputMode="decimal" className="tabular-nums" defaultValue={row && row.requestedCents > 0 ? fromCents(row.requestedCents) : ''} />
          </Field>
          <Field label={isGrant ? 'Amount awarded, in dollars' : 'Amount committed, in dollars'} hint="Leave empty until it is won. Empty counts the amount asked for.">
            <Input name="awarded" inputMode="decimal" className="tabular-nums" defaultValue={fromCents(d?.awardedCents ?? null)} />
          </Field>
          <Field label={DEADLINE_LABEL[kind]}>
            <Input type="date" name="deadline" defaultValue={row?.deadline ?? ''} />
          </Field>
          {isGrant && (
            <Field label="Decision expected">
              <Input type="date" name="decision_expected" defaultValue={d?.decisionExpected ?? ''} />
            </Field>
          )}
          <Field label="Restricted or unrestricted">
            <Select
              name="restricted"
              defaultValue={d?.restricted == null ? '' : d.restricted ? 'yes' : 'no'}
              emptyLabel="Not known yet"
              options={[{ value: 'yes', label: 'Restricted to a purpose' }, { value: 'no', label: 'Unrestricted' }]}
            />
          </Field>
          <Field label="Which entity applies">
            <Select name="entity" defaultValue={d?.entity ?? ''} emptyLabel="Not decided yet" options={Object.entries(ENTITY_LABEL).map(([value, label]) => ({ value, label }))} />
          </Field>
        </div>

        <div role="group" aria-labelledby="report-dates" className="space-y-2">
          <p className={labelClasses} id="report-dates">Report due dates</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {reports.map((r, i) => (
              <div key={i} className="flex items-center gap-3">
                <Input type="date" name={`report_due_${i}`} defaultValue={r?.due ?? ''} aria-label={`Report ${i + 1} due`} />
                <Checkbox name={`report_done_${i}`} defaultChecked={r?.done ?? false} label="Sent" />
              </div>
            ))}
          </div>
          <p className="text-meta text-muted">Tick Sent when a report has gone in. Clear a date to remove it.</p>
        </div>

        <div role="group" aria-labelledby="doc-links" className="space-y-2">
          <p className={labelClasses} id="doc-links">Links to the documents</p>
          {links.map((l, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[220px_minmax(0,1fr)]">
              <Input name={`link_label_${i}`} maxLength={80} defaultValue={l?.label ?? ''} placeholder="What it is" aria-label={`Document ${i + 1} name`} />
              <Input name={`link_url_${i}`} inputMode="url" maxLength={500} defaultValue={l?.url ?? ''} placeholder="https://" aria-label={`Document ${i + 1} link`} />
            </div>
          ))}
        </div>

        <Field label="Note">
          <Textarea name="note" rows={3} maxLength={MAX_GRANT_NOTE} defaultValue={d?.note ?? ''} />
        </Field>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={buttonClasses('primary', 'sm')}>Save</button>
          <Link href={GRANTS_HREF} className="text-body-sm text-muted underline-offset-2 hover:text-text hover:underline">Cancel</Link>
          {row && <Link href={row.href} className="text-body-sm text-muted underline-offset-2 hover:text-text hover:underline">Open the Deal for follow-ups and notes</Link>}
        </div>
      </form>
    </section>
  )
}

export default async function AdminGrantsPage({ searchParams }: { searchParams: Promise<{ add?: string; edit?: string; saved?: string }> }) {
  // Site Admin and up, the gate the Pipeline board uses. That board admits no staff domain, so none here.
  await requireAdmin('admin')
  const [query, view] = await Promise.all([searchParams, loadGrants()])
  const description = 'Every grant and sponsorship, where it stands, and what is due next. Year-one goal 4 reads its number from here.'

  if (!view.available || !view.numbers) {
    return (
      <AdminTemplate eyebrow="Business" title="Grants and sponsors" description={description}>
        <EmptyState
          variant="error"
          icon={HandCoins}
          title="Grants and sponsors are not available right now"
          description="The Deals could not be read, so no numbers are shown. Nothing has been lost. Try again in a minute."
        />
      </AdminTemplate>
    )
  }

  const n = view.numbers
  const saved = query.saved ? SAVED[query.saved] : undefined
  const editing = query.edit ? (view.rows.find((r) => r.id === query.edit) ?? null) : null
  const formKind: GrantKind | null = editing ? editing.kind : isGrantKind(query.add) ? query.add : null
  const sponsor = view.fiscalSponsor
  const target = view.summary.targetCents
  const empty = view.rows.length === 0

  return (
    <AdminTemplate eyebrow="Business" title="Grants and sponsors" description={description} width="wide">
      <div className="space-y-8">
        {saved && (
          <p role="status" className={cn('rounded-card border border-border bg-surface p-3 text-body-sm', saved.tone === 'success' ? 'text-success' : saved.tone === 'warning' ? 'text-warning' : 'text-danger')}>
            {saved.text}
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <StatCard
            label={view.wonOver.kind === 'year_one' ? 'Won in year one' : 'Won so far'}
            value={`${dollars(n.wonCents)} of ${dollars(target)}`}
            icon={CircleDollarSign}
            detail={`${n.wonCount} awarded, committed or paid`}
            href="#grants-list"
          />
          <StatCard label="Asked for and waiting" value={dollars(n.pendingCents)} icon={Hourglass} detail={`${n.pendingCount} out for an answer, ${n.openCount} still in play`} href="#grants-list" />
          <StatCard
            label="Next deadline"
            value={n.nextDeadline ? day(n.nextDeadline.date) : 'None'}
            icon={CalendarClock}
            detail={n.nextDeadline ? n.nextDeadline.label : 'No date is set on anything open'}
            href="#deadlines"
          />
          <StatCard label={`Applications due in ${DUE_SOON_DAYS} days`} value={n.dueSoonCount} icon={FileText} detail="Grants not yet submitted" href="#deadlines" />
          <StatCard label="Reports due" value={n.reportsDue} icon={FileText} detail={`Late, or due in the next ${DUE_SOON_DAYS} days`} href="#deadlines" />
          <StatCard
            label="Fiscal sponsor"
            value={sponsor ? (sponsor.live ? 'Live' : 'Not yet') : 'Not available'}
            icon={Landmark}
            detail={sponsor ? (sponsor.live ? 'The Foundation is live under a fiscal sponsor' : 'The Foundation is not live under a fiscal sponsor yet') : 'Could not be read just now'}
            href={`${GOALS_PAGE}#goals-edit`}
          />
        </div>

        <div className="space-y-1 text-body-sm text-muted">
          <p>{wonOverLine(view)}.</p>
          <p>
            Goal 4 is done when {dollars(target)} is won and the Foundation is live under a fiscal sponsor.{' '}
            {sponsor?.note ? `Note from Goals: ${sponsor.note} ` : ''}
            <Link href={`${GOALS_PAGE}#goals-edit`} className={linkCls}>Change the fiscal sponsor line on Goals</Link>.
          </p>
          {view.details === 'off' && <p className="text-warning">Grant details are not switched on yet. A grant can be added and moved between open, won and lost, but its funder, its own stage, report dates and links are not kept until they are.</p>}
          {view.details === 'error' && <p className="text-danger">Grant details could not be read just now, so each row shows only what its Deal holds.</p>}
          {!view.followUps && <p className="text-danger">Follow-ups could not be read just now, so no next step is shown.</p>}
        </div>

        {formKind && <GrantForm kind={formKind} row={editing} detailsOn={view.details === 'on'} />}

        {empty ? (
          !formKind && (
            <EmptyState
              icon={HandCoins}
              title="Nothing is tracked yet"
              description="No grant and no sponsor has been added. Add the first one and it shows here, on the Pipeline board and in goal 4."
              action={<AddButtons />}
            />
          )
        ) : (
          <>
            <div id="grants-list" className="flex scroll-mt-24 flex-wrap items-center justify-between gap-3">
              <p className="text-body-sm text-muted">
                {n.lateCount > 0 ? `${n.lateCount} ${n.lateCount === 1 ? 'has' : 'have'} something late.` : 'Nothing is late.'} Open a name for the Deal, its follow-ups and its notes.
              </p>
              <AddButtons />
            </div>

            <Lane kind="grant" rows={view.rows} title={`${KIND_LABEL.grant}s`} id="grants" />
            <Lane kind="sponsorship" rows={view.rows} title="Sponsors" id="sponsors" />

            <section aria-labelledby="deadlines" className="scroll-mt-24">
              <SectionHeader id="deadlines" title={`Deadlines, next ${DEADLINE_HORIZON_DAYS} days`} />
              {view.deadlines.length === 0 ? (
                <p className="text-body-sm text-muted">No application, decision or report date falls in the next {DEADLINE_HORIZON_DAYS} days, and none is late.</p>
              ) : (
                <ul className="space-y-2">
                  {view.deadlines.map((d) => <DeadlineLine key={`${d.dealId}-${d.what}-${d.date}`} d={d} />)}
                </ul>
              )}
            </section>
          </>
        )}

        <section aria-labelledby="grants-rules">
          <SectionHeader id="grants-rules" title="How this is counted" />
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-muted">
            <li>
              Every grant and sponsorship is a Deal on Frequency&apos;s own <Link href={PIPELINE_PAGE} className={linkCls}>Pipeline</Link>, in the Grants or the Sponsors lane. Follow-ups are added on the Deal and show on Today.
            </li>
            <li>Won is a grant that is Awarded or Reporting, or a sponsorship that is Committed or Paid. It counts the amount awarded when one is entered, and the amount asked for when not.</li>
            <li>Asked for and waiting is a grant that is Submitted, or a sponsorship that is Pitched or Negotiating.</li>
            <li>A stage saved here moves the Deal to the matching open, won or lost column on the Pipeline. If the Deal is moved there afterwards, the Pipeline wins and the stage here follows it.</li>
            <li>An application deadline counts until the grant is submitted, a decision date while it is out, and a report date until it is ticked as sent.</li>
            <li>
              The target and the fiscal sponsor line are set on <Link href={GOALS_PAGE} className={linkCls}>Goals</Link>, where goal 4 reads the won amount from this page.
            </li>
            <li>When something cannot be read this page says so. It never shows a zero that was not counted. Every save is written to the audit log.</li>
          </ul>
        </section>
      </div>
    </AdminTemplate>
  )
}
