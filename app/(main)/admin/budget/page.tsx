import Link from 'next/link'
import { PieChart, Receipt, Scale, TrendingUp, Wallet } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { isStaff } from '@/lib/core/roles'
import { AdminTemplate } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge, type BadgeTone } from '@/components/ui/badge'
import { Button, buttonClasses } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { ProgressTrack } from '@/components/ui/progress-track'
import { formatDateShort } from '@/lib/format-date'
import { HOME_TZ } from '@/lib/time/home-zone'
import { cn } from '@/lib/utils'
import { loadBudget } from '@/lib/ops/budget'
import { BUDGET_HREF, CATEGORIES, MAX_SPEND_NOTE, MAX_VENDOR, needsBoth, type CategoryLine, type SpendEntry, type SpendMode } from '@/lib/ops/budget-core'
import { dollars, tileDollars } from '@/lib/ops/money-core'
import { deleteSpendEntryAction, saveBudgetLimitsAction, saveMonthAmountsAction, saveSpendEntryAction } from './actions'

// /admin/budget (LIVE-3744): what Frequency spends each month, by category, against a monthly limit, with
// the last six months beside it. The COO owns the budget; this is the page that shows it. Two categories
// are read live (AI, Ads); the rest are entered by hand, and the page says which is which and how fresh
// each number is. Site Admin and up, plus a staff role that reads Finance, exactly as /admin/money. Only
// Site Admin and up can change anything. The rules live in lib/ops/budget-core.ts.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Budget' }

const COO_PAGE = '/build/governance/coo'
const linkCls = 'text-text underline underline-offset-2 hover:text-primary-strong'
const DESCRIPTION = 'What Frequency spends each month, by category, against its limit.'

// A stored day (YYYY-MM-DD) is a calendar date, not a moment: read it at noon UTC so no time zone can
// move it to the day before.
const day = (iso: string) => formatDateShort(`${iso}T12:00:00Z`, 'UTC')
const fromCents = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2))
const money = (cents: number | null) => (cents === null ? 'Not available' : dollars(cents))

const MODE: Record<SpendMode, { label: string; tone: BadgeTone }> = {
  live: { label: 'Live', tone: 'success' },
  by_hand: { label: 'By hand', tone: 'primary' },
  not_entered: { label: 'Not entered', tone: 'warning' },
  unavailable: { label: 'Not available', tone: 'neutral' },
}

const SAVED: Record<string, { tone: 'success' | 'warning' | 'danger'; text: string }> = {
  yes: { tone: 'success', text: 'Saved.' },
  off: { tone: 'warning', text: 'Entering spend is not switched on yet, so nothing was saved.' },
  amount: { tone: 'danger', text: 'That did not save. Check the amounts and the date: an amount is dollars, like 120 or 19.99. Nothing was changed.' },
  gone: { tone: 'warning', text: 'That entry was already removed. Nothing was changed.' },
  no: { tone: 'danger', text: 'That did not save. Nothing was changed. Try again in a minute.' },
}

function Table({ caption, head, children }: { caption: string; head: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface">
      <table className="w-full text-body-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-surface-elevated/60 text-left text-meta text-muted">{head}</thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  )
}

/** How fresh a number is, in words. */
function freshness(line: CategoryLine, names: Record<string, string>, isCurrent: boolean): string | null {
  if (line.mode === 'live') {
    if (!isCurrent) return 'Read from the source for the whole month.'
    return line.asOf ? `Read just now. The newest spend it counts is from ${formatDateShort(line.asOf, HOME_TZ)}.` : 'Read just now.'
  }
  if (line.mode === 'by_hand' && line.enteredAt) {
    const who = line.enteredBy ? (names[line.enteredBy] ?? 'a teammate') : 'a teammate'
    return `Entered by ${who} on ${formatDateShort(line.enteredAt, HOME_TZ)}.`
  }
  return null
}

function CategoryCard({ line, names, isCurrent, emailsSent }: { line: CategoryLine; names: Record<string, string>; isCurrent: boolean; emailsSent: number | null }) {
  const has = line.spentCents !== null
  const fresh = freshness(line, names, isCurrent)
  const limitWords =
    line.limitCents === null ? 'No limit set'
    : !has ? `Limit ${dollars(line.limitCents)}`
    : line.over ? `Over the limit by ${dollars(-line.leftCents!)}`
    : `${dollars(line.leftCents!)} left`

  return (
    <article aria-labelledby={`budget-${line.key}`} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 lift-1 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id={`budget-${line.key}`} className="text-body font-semibold text-text">{line.label}</h3>
          <p className="text-meta text-muted">{line.vendors}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {line.over && <Badge tone="danger" size="sm">Over the limit</Badge>}
          <Badge tone={MODE[line.mode].tone} size="sm">{MODE[line.mode].label}</Badge>
        </div>
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <p className="text-stat-sm font-semibold tabular-nums text-text">
          {has ? dollars(line.spentCents!) : line.mode === 'not_entered' ? 'Not entered' : 'Not available'}
          {has && line.limitCents !== null && <span className="text-body-sm font-normal text-muted"> of {dollars(line.limitCents)}</span>}
        </p>
        {line.percent !== null && <p className="text-body-sm tabular-nums text-muted">{line.percent}%</p>}
      </div>

      {line.percent !== null && (
        <ProgressTrack
          value={Math.min(100, line.percent)}
          label={`${line.label}: ${dollars(line.spentCents!)} of ${dollars(line.limitCents!)}. ${limitWords}.`}
          tone={line.over ? 'danger' : line.percent >= 80 ? 'warning' : 'primary'}
        />
      )}

      <div className="space-y-1 text-body-sm text-muted">
        <p className={cn('font-medium', line.over ? 'text-danger' : 'text-text')}>{limitWords}.</p>
        <p>{line.source}.{fresh ? ` ${fresh}` : ''}</p>
        {line.entryCount > 0 && line.baseCents !== null && (
          <p>Includes {line.entryCount === 1 ? 'one one-off entry' : `${line.entryCount} one-off entries`}, {dollars(line.entriesCents)}.</p>
        )}
        {line.liveDown && <p>The live read did not answer, so this is the amount entered by hand.</p>}
        {line.note && <p>Note: {line.note}</p>}
        {line.key === 'email' && (
          <p>{emailsSent === null ? 'The count of emails sent is not available just now.' : `${emailsSent.toLocaleString('en-US')} emails sent this month, counted live. Email is billed by plan, so this is not a cost.`}</p>
        )}
        <p>{line.about}</p>
      </div>
    </article>
  )
}

function EntryForm({ entry, month, today }: { entry: SpendEntry | null; month: string; today: string }) {
  return (
    <form action={saveSpendEntryAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[150px_180px_minmax(0,1fr)_130px]">
      <input type="hidden" name="view_month" value={month} />
      {entry && <input type="hidden" name="id" value={entry.id} />}
      <Field label="Date">
        <Input type="date" name="spent_on" required defaultValue={entry?.spentOn ?? (today.startsWith(month) ? today : `${month}-01`)} />
      </Field>
      <Field label="Category">
        <Select name="category" defaultValue={entry?.category ?? 'tools'} options={CATEGORIES.map((c) => ({ value: c.key, label: c.label }))} />
      </Field>
      <Field label="Who was paid">
        <Input name="vendor" required maxLength={MAX_VENDOR} defaultValue={entry?.vendor ?? ''} />
      </Field>
      <Field label="Amount, in dollars">
        <Input name="amount" required inputMode="decimal" className="tabular-nums" defaultValue={entry ? fromCents(entry.cents) : ''} />
      </Field>
      <div className="sm:col-span-2 lg:col-span-3">
        <Field label="Note">
          <Input name="note" maxLength={MAX_SPEND_NOTE} defaultValue={entry?.note ?? ''} />
        </Field>
      </div>
      <div className="flex items-end">
        <Button type="submit" size="sm">{entry ? 'Save changes' : 'Add entry'}</Button>
      </div>
    </form>
  )
}

export default async function AdminBudgetPage({ searchParams }: { searchParams: Promise<{ month?: string; saved?: string }> }) {
  // Site Admin and up, plus a staff role that can read Finance: the same door as /admin/money.
  const viewer = await requireAdmin('admin', { staff: 'finance', staffLevel: 'read' })
  // Reading Finance opens the page. Changing a number takes Site Admin and up, and each action checks again.
  const canEdit = isStaff(viewer.webRole)
  const query = await searchParams
  const view = await loadBudget(query.month)
  const saved = query.saved ? SAVED[query.saved] : undefined

  if (!view.available && view.storage === 'error') {
    return (
      <AdminTemplate eyebrow="Business" title="Budget" description={DESCRIPTION}>
        <EmptyState
          variant="error"
          icon={PieChart}
          title="The budget is not available right now"
          description="None of the numbers could be read, so none are shown. Nothing has been lost. Try again in a minute."
        />
      </AdminTemplate>
    )
  }

  const { totals, projection } = view
  const agreed = view.settings?.agreedLimitCents ?? null
  const handRows = view.lines.filter((l) => l.mode !== 'live')
  const monthHref = (key: string) => (key === view.currentMonth ? BUDGET_HREF : `${BUDGET_HREF}?month=${key}`)

  return (
    <AdminTemplate eyebrow="Business" title="Budget" description={DESCRIPTION} width="wide">
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-body font-bold text-text">{view.monthLabel}</p>
            <p className="text-meta text-muted">
              {view.isCurrent ? `This month so far, Pacific time. Day ${Number(view.clock.today.slice(8))} of ${view.clock.daysInMonth}.` : 'A past month, in full.'}
            </p>
          </div>
          {!view.isCurrent && <Link href={BUDGET_HREF} className={buttonClasses('secondary', 'sm')}>This month</Link>}
        </div>

        {saved && (
          <p role="status" className={cn('rounded-card border border-border bg-surface p-3 text-body-sm', saved.tone === 'success' ? 'text-success' : saved.tone === 'warning' ? 'text-warning' : 'text-danger')}>
            {saved.text}
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label={view.isCurrent ? 'Spent this month' : 'Spent that month'}
            value={totals.spentCents === null ? 'Nothing recorded' : tileDollars(totals.spentCents)}
            icon={Wallet}
            detail={totals.limitCents === null ? 'No limit is set yet' : `Of a ${dollars(totals.limitCents)} limit${totals.percent !== null ? `, ${totals.percent}%` : ''}`}
            href="#budget-categories"
          />
          <StatCard
            label={totals.over ? 'Over the limit' : 'Left this month'}
            value={totals.leftCents === null ? 'Not known' : tileDollars(Math.abs(totals.leftCents))}
            icon={Scale}
            detail={totals.leftCents === null ? 'Needs a limit and some spend' : totals.over ? 'Spend is above the total limit' : 'Before the total limit is reached'}
            href={canEdit ? '#budget-limits' : undefined}
          />
          <StatCard
            label="Month at this rate"
            value={projection ? tileDollars(projection.cents) : 'No estimate'}
            icon={TrendingUp}
            detail={projection ? `An estimate, from the daily rate of ${projection.from.join(' and ')}` : view.isCurrent ? 'No live number to estimate from' : 'Only for the month that is running'}
          />
          <StatCard
            label="Net after spend"
            value={view.netAfterSpendCents === null ? 'Not available' : tileDollars(view.netAfterSpendCents)}
            icon={Receipt}
            detail={view.isCurrent ? `Net revenue ${money(view.netRevenueCents)}, minus spend recorded so far` : 'Only for the month that is running'}
            href="/admin/money"
          />
        </div>

        {view.storage === 'off' && (
          <p className="rounded-card border border-border bg-surface p-3 text-body-sm text-muted">
            Entering spend is not switched on yet. The live categories and the limits work today. The place to keep the amounts entered by hand is built and waiting to be turned on, so those categories read not entered for now.
          </p>
        )}
        {view.missing.length > 0 && (
          <p className="text-body-sm text-muted">Some things could not be read, so they say not available: {[...new Set(view.missing)].join(', ')}.</p>
        )}
        {view.isCurrent && view.staleCategories.length > 0 && view.storage === 'on' && (
          <p className="text-body-sm text-muted">
            Nothing is entered yet this month for: {view.staleCategories.join(', ')}. Type 0 where nothing was spent, so the total is known to be whole.
          </p>
        )}
        {view.netRevenuePartial && <p className="text-body-sm text-muted">Part of Money did not answer, so net revenue may be short.</p>}

        <section aria-labelledby="budget-categories" className="scroll-mt-24">
          <SectionHeader id="budget-categories" title="By category" />
          {view.overCategories.length > 0 && <p className="mb-3 text-body-sm font-medium text-danger">Over the limit: {view.overCategories.join(', ')}.</p>}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {view.lines.map((line) => (
              <CategoryCard key={line.key} line={line} names={view.names} isCurrent={view.isCurrent} emailsSent={view.emailsSent} />
            ))}
          </div>
        </section>

        <section aria-labelledby="budget-history">
          <SectionHeader id="budget-history" title="The last six months" />
          <Table
            caption="Spend by month and category"
            head={
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Month</th>
                {CATEGORIES.map((c) => (
                  <th key={c.key} scope="col" className="px-3 py-2 text-right font-medium">{c.label}</th>
                ))}
                <th scope="col" className="px-3 py-2 text-right font-medium">Total</th>
              </tr>
            }
          >
            {[...view.history].reverse().map((m) => (
              <tr key={m.key} className={m.key === view.month ? 'bg-surface-elevated/40' : undefined}>
                <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-medium">
                  <Link href={monthHref(m.key)} className={linkCls}>{m.label}</Link>
                  {m.toDate && <span className="ml-1 text-meta font-normal text-muted">so far</span>}
                </th>
                {CATEGORIES.map((c) => (
                  <td key={c.key} className="px-3 py-2 text-right tabular-nums text-text">
                    {m.byCategory[c.key] === null ? <span className="text-muted">none</span> : dollars(m.byCategory[c.key]!)}
                  </td>
                ))}
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-text">
                  {m.totalCents === null ? <span className="font-normal text-muted">none</span> : dollars(m.totalCents)}
                  {m.totalCents !== null && m.missing.length > 0 && <span className="ml-1 text-meta font-normal text-muted">partial</span>}
                </td>
              </tr>
            ))}
          </Table>
          <p className="mt-2 text-meta text-muted">
            &quot;none&quot; means no number was recorded, not that nothing was spent. A total marked partial leaves those categories out. Open a month to see it or to fill it in.
          </p>
        </section>

        <section aria-labelledby="budget-entries" className="scroll-mt-24">
          <SectionHeader id="budget-entries" title={`One-off spend in ${view.monthLabel}`} count={view.entries.length} />
          {view.storage !== 'on' ? (
            <p className="text-body-sm text-muted">{view.storage === 'off' ? 'One-off entries can be added once entering spend is switched on.' : 'The one-off entries could not be read just now. Try again in a minute.'}</p>
          ) : (
            <div className="space-y-4">
              {view.entries.length === 0 ? (
                <p className="text-body-sm text-muted">No one-off entries are dated in this month.</p>
              ) : (
                <ul className="divide-y divide-border rounded-card border border-border bg-surface lift-1">
                  {view.entries.map((e) => (
                    <li key={e.id} className="space-y-2 px-4 py-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <p className="text-body-sm text-text">
                          <span className="font-semibold">{e.vendor}</span>
                          <span className="text-muted"> · {CATEGORIES.find((c) => c.key === e.category)?.label} · {day(e.spentOn)}</span>
                        </p>
                        <p className="flex flex-wrap items-center gap-2 text-body-sm font-semibold tabular-nums text-text">
                          {needsBoth(e.cents, agreed) && <Badge tone="warning" size="sm">Needs both of you</Badge>}
                          {dollars(e.cents)}
                        </p>
                      </div>
                      {e.note && <p className="text-body-sm text-muted">{e.note}</p>}
                      <p className="text-meta text-muted">
                        {e.enteredAt ? `Entered by ${e.enteredBy ? (view.names[e.enteredBy] ?? 'a teammate') : 'a teammate'} on ${formatDateShort(e.enteredAt, HOME_TZ)}.` : ''}
                      </p>
                      {canEdit && (
                        <details>
                          <summary className="cursor-pointer text-body-sm text-text underline underline-offset-2">Change or delete</summary>
                          <div className="mt-3 space-y-3">
                            <EntryForm entry={e} month={view.month} today={view.clock.today} />
                            <form action={deleteSpendEntryAction}>
                              <input type="hidden" name="view_month" value={view.month} />
                              <input type="hidden" name="id" value={e.id} />
                              <Button type="submit" size="sm" variant="secondary">Delete this entry</Button>
                            </form>
                          </div>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {agreed !== null && (
                <p className="text-meta text-muted">An entry above {dollars(agreed)}, the agreed spending limit, is marked as needing both the COO and the Janitor.</p>
              )}
              {canEdit && (
                <div className="rounded-card border border-dashed border-border p-4">
                  <p className="mb-3 text-body-sm font-semibold text-text">Add a one-off entry</p>
                  <EntryForm entry={null} month={view.month} today={view.clock.today} />
                </div>
              )}
            </div>
          )}
        </section>

        {canEdit && view.storage === 'on' && (
          <section aria-labelledby="budget-enter" className="scroll-mt-24">
            <SectionHeader id="budget-enter" title={`Amounts entered by hand for ${view.monthLabel}`} />
            <form action={saveMonthAmountsAction} className="space-y-4">
              <input type="hidden" name="view_month" value={view.month} />
              <input type="hidden" name="month" value={view.month} />
              <ul className="space-y-2">
                {handRows.map((line) => (
                  <li key={line.key} className="grid gap-2 rounded-card border border-border bg-surface p-3 sm:grid-cols-[minmax(0,1fr)_150px_minmax(0,1.5fr)] sm:items-center">
                    <input type="hidden" name="category" value={line.key} />
                    <div className="min-w-0">
                      <p className="text-body-sm font-semibold text-text">{line.label}</p>
                      <p className="text-meta text-muted">{line.vendors}</p>
                    </div>
                    <Input
                      name={`amount_${line.key}`}
                      inputMode="decimal"
                      className="tabular-nums"
                      placeholder="Dollars"
                      aria-label={`${line.label}: amount for the month, in dollars`}
                      defaultValue={line.mode === 'by_hand' && line.baseCents !== null ? fromCents(line.baseCents) : ''}
                    />
                    <Input name={`note_${line.key}`} maxLength={MAX_SPEND_NOTE} placeholder="Note" aria-label={`${line.label}: note`} defaultValue={line.note} />
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit">Save the month</Button>
                <p className="text-meta text-muted">The whole month for each category, from its invoice. Type 0 where nothing was spent. Leave a box empty to say it is not entered yet.</p>
              </div>
            </form>
          </section>
        )}

        {canEdit && (
          <section aria-labelledby="budget-limits" className="scroll-mt-24">
            <SectionHeader id="budget-limits" title="Limits" />
            {view.settings ? (
              <form action={saveBudgetLimitsAction} className="space-y-4">
                <input type="hidden" name="view_month" value={view.month} />
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {CATEGORIES.map((c) => (
                    <Field key={c.key} label={`${c.label}, a month`}>
                      <Input name={`limit_${c.key}`} inputMode="decimal" className="tabular-nums" placeholder="No limit" defaultValue={view.settings!.limits[c.key] === undefined ? '' : fromCents(view.settings!.limits[c.key]!)} />
                    </Field>
                  ))}
                </div>
                <div className="max-w-md">
                  <Field label="Agreed spending limit, for one thing" hint="What the COO may spend on one thing without asking. A one-off entry above it is marked as needing both of you.">
                    <Input name="agreed_limit" inputMode="decimal" className="tabular-nums" placeholder="Not agreed yet" defaultValue={agreed === null ? '' : fromCents(agreed)} />
                  </Field>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="submit">Save limits</Button>
                  <p className="text-meta text-muted">In dollars. Leave a box empty for no limit. The total limit is the sum of the eight.</p>
                </div>
              </form>
            ) : (
              <p className="text-body-sm text-muted">The limits could not be read just now, so they cannot be changed. Try again in a minute.</p>
            )}
          </section>
        )}

        <section aria-labelledby="budget-rules">
          <SectionHeader id="budget-rules" title="Where these numbers come from" />
          <ul className="list-disc space-y-1 pl-5 text-body-sm text-muted">
            <li>
              The budget is the Chief Operating Officer&apos;s to own: vendors and tools within budget, and spending up to an agreed limit. See the <Link href={COO_PAGE} className={linkCls}>Chief Operating Officer page</Link>.
            </li>
            <li>AI is read live from the site&apos;s own record of every paid model call. It does not include a subscription bought outside the site: add that as a one-off entry.</li>
            <li>Ads is read live from Google Analytics, which reports what Google Ads charged. It can run up to a day behind, and the Google Ads invoice is the final word.</li>
            <li>Hosting, Database, Email, Payment fees, Domains and tools, and Other are entered by hand, because no billing read is wired for them. Each shows who entered it and when.</li>
            <li>A category&apos;s spend is its live number or its amount entered by hand, plus any one-off entries dated that month.</li>
            <li>The month at this rate is an estimate: the live categories so far, divided by the days gone, times the days in the month. Amounts entered by hand are taken as entered.</li>
            <li>
              Net after spend is this month&apos;s net revenue on <Link href="/admin/money" className={linkCls}>Money</Link> minus the spend recorded here so far. It is only as whole as what has been entered.
            </li>
            <li>When a number cannot be read it says not available, and a category with nothing entered says not entered. Neither is ever shown as $0.</li>
            <li>Months are Pacific time. Every change here is written to the audit log with who made it and what changed.</li>
          </ul>
        </section>
      </div>
    </AdminTemplate>
  )
}
