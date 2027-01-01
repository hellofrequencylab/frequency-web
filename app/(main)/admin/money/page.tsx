import Link from 'next/link'
import { RefundReview } from './refund-review'
import { CircleDollarSign, HandCoins, TrendingUp, UserMinus, Users } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { isJanitor } from '@/lib/core/roles'
import { FinancialsTab } from '@/components/admin/insights/financials-tab'
import { AdminTemplate } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { ProgressTrack } from '@/components/ui/progress-track'
import { HOME_TZ } from '@/lib/time/home-zone'
import { FOUNDING_YEAR } from '@/lib/billing/founding-year'
import { FOUNDING_MONTH } from '@/lib/billing/founding-month'
import { loadMoney } from '@/lib/ops/money'
import { StartupSplitSection } from './startup-split-section'
import { ThemeSalesSection } from './theme-sales-section'
import { MIN_CHURN_BASE, MONEY_KINDS, MONEY_KIND_LABEL, dollars, monthLabel, tileDollars, targetPercent, type ChurnEvent, type PayerBasis, type PayerLine } from '@/lib/ops/money-core'

// /admin/money (LIVE-3740): what Frequency itself earns, in one page. Monthly recurring revenue and what
// it is made of, what came in each month, who pays today, and who stopped. Read-only and staff-only: Site
// Admin and up, plus anyone whose staff role can read Finance (Accounting). The Console wears the
// Frequency admin kit only. Where each number comes from is in lib/ops/money.ts and in the page footer.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Money' }

const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { timeZone: HOME_TZ, month: 'short', day: 'numeric', year: 'numeric' })

const BASIS_WORDS: Record<PayerBasis, string> = {
  subscription: 'Billed by Stripe',
  founding_year: 'Founding Year, paid up front',
  agreement: 'Agreement, paid by hand',
}

const TH = 'px-4 py-2.5 font-medium'
const TD = 'px-4 py-2.5'
const NUM = 'text-right tabular-nums'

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

function Name({ name, href }: { name: string; href: string | null }) {
  return href ? (
    <Link href={href} className="font-medium text-text underline-offset-2 hover:underline">
      {name}
    </Link>
  ) : (
    <span className="font-medium text-text">{name}</span>
  )
}

function PayerRows({ lines }: { lines: PayerLine[] }) {
  return (
    <>
      {lines.map((l) => (
        <tr key={l.key}>
          <td className={TD}>
            <Name name={l.name} href={l.href} />
          </td>
          <td className={TD}>{l.plan}</td>
          <td className={`${TD} text-muted`}>
            {BASIS_WORDS[l.basis]}
            {l.method === 'cash' && l.basis === 'founding_year' ? ', in cash' : ''}
            {l.state === 'past_due' && (
              <>
                {' '}
                <Badge tone="warning" size="sm">Payment late</Badge>
              </>
            )}
          </td>
          <td className={`${TD} ${NUM}`}>{l.upFrontCents ? dollars(l.upFrontCents) : ''}</td>
          <td className={`${TD} ${NUM}`}>{l.monthlyCents === null ? 'Not known' : dollars(l.monthlyCents)}</td>
        </tr>
      ))}
    </>
  )
}

const REASON: Record<ChurnEvent['reason'], string> = { cancelled: 'Cancelled', lapsed: 'Ended', overdue: 'Agreement ran out' }

function StoppedList({ events }: { events: ChurnEvent[] }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
      {events.map((e) => (
        <li key={e.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-body-sm">
          <span>
            <Name name={e.name} href={e.href} /> <span className="text-muted">· {e.plan}</span>
          </span>
          <span className="text-meta text-muted">
            {REASON[e.reason]} {day(e.at)}
          </span>
        </li>
      ))}
    </ul>
  )
}

export default async function AdminMoneyPage({ searchParams }: { searchParams: Promise<{ theme_refund?: string; review_sale?: string; refund_page?: string }> }) {
  const { webRole } = await requireAdmin('admin', { staff: 'finance', staffLevel: 'read' })
  const { theme_refund: themeRefund, review_sale, refund_page } = await searchParams
  const review = <RefundReview reference={review_sale} page={refund_page} />
  const view = await loadMoney()
  const { summary, mrr, months, totals, churn } = view

  if (!summary.available) {
    return (
      <AdminTemplate eyebrow="Platform" title="Money" description="What Frequency earns, who pays, and who stopped." width="wide">
        {review}
        <EmptyState
          variant="error"
          icon={CircleDollarSign}
          title="The money numbers are not available right now"
          description={`These could not be read: ${view.unreadable.join(', ') || 'our own records'}. Nothing is shown rather than a number that might be wrong. Try again in a minute.`}
        />
      </AdminTemplate>
    )
  }

  const paying = view.payers.filter((l) => l.state === 'paying' || l.state === 'past_due')
  const waiting = view.payers.filter((l) => l.state === 'trial' || l.state === 'founding_month')
  const thisMonth = months[months.length - 1]
  const lastMonth = months[months.length - 2]
  const percent = targetPercent(mrr.mrrCents, summary.mrrTargetCents)
  const shownKinds = MONEY_KINDS.filter((k) => totals.byKind[k] > 0 || k === 'plans')
  const monthsNewestFirst = [...months].reverse()
  const older90 = churn.last90.filter((e) => !churn.last30.some((x) => x.key === e.key))
  const payingByPlan = mrr.byPlan.map((p) => `${p.count} ${p.plan}`).join(', ')

  return (
    <AdminTemplate
      eyebrow="Platform"
      title="Money"
      description="What Frequency itself earns: monthly recurring revenue, what came in each month, who pays today and who stopped. A Space's own sales are not counted here, only the fee Frequency keeps on them."
      width="wide"
    >
      <div className="space-y-10">
        {summary.partial && (
          <p role="status" className="rounded-card border border-warning/40 bg-warning-bg px-4 py-3 text-body-sm text-text">
            Some numbers on this page are short. Missing: {view.missing.join('; ')}.
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Monthly recurring revenue"
            value={tileDollars(mrr.mrrCents)}
            icon={TrendingUp}
            detail={`${dollars(mrr.billedCents)} billed, ${dollars(mrr.prepaidCents)} from prepaid Founding Years`}
            href="#mrr"
          />
          <StatCard
            label={`Net in ${thisMonth.label}, so far`}
            value={tileDollars(thisMonth.netCents)}
            icon={CircleDollarSign}
            detail={lastMonth ? `${dollars(lastMonth.netCents)} in ${lastMonth.label}` : undefined}
            href="#months"
          />
          <StatCard label="Paying now" value={mrr.payingCount} icon={Users} detail={payingByPlan || 'Nobody yet'} href="#paying" />
          <StatCard
            label="Stopped paying, last 30 days"
            value={churn.last30.length}
            icon={UserMinus}
            detail={`${churn.last90.length} in the last 90 days`}
            href="#stopped"
          />
        </div>

        {review}

        <section aria-labelledby="money-target">
          <SectionHeader id="money-target" title="Year one target" />
          <div className="rounded-card border border-border bg-surface px-4 py-4">
            <p className="mb-3 text-body-sm text-text">
              <span className="font-semibold">{dollars(mrr.mrrCents)}</span> of {dollars(summary.mrrTargetCents)} a month, {percent}% of the way.{' '}
              <span className="text-muted">{dollars(Math.max(0, summary.mrrTargetCents - mrr.mrrCents))} a month to go.</span>
            </p>
            <ProgressTrack value={percent} label={`Monthly recurring revenue is ${percent}% of the year one target`} size="lg" />
          </div>
        </section>

        <StartupSplitSection />

        <ThemeSalesSection notice={themeRefund} />

        <section aria-labelledby="mrr">
          <SectionHeader id="mrr" title="What monthly recurring revenue is made of" />
          {mrr.byPlan.length === 0 ? (
            <EmptyState variant="first-use" icon={TrendingUp} title="Nothing recurs yet" description="A paid plan, a Founding Year or a Crew membership shows up here the day it is paid." />
          ) : (
            <Table
              caption="Monthly recurring revenue by plan"
              head={
                <tr>
                  <th className={TH}>Plan</th>
                  <th className={TH}>How it is paid</th>
                  <th className={`${TH} text-right`}>Paying</th>
                  <th className={`${TH} text-right`}>Per month</th>
                </tr>
              }
            >
              {mrr.byPlan.map((p) => (
                <tr key={`${p.plan}:${p.basis}`}>
                  <td className={`${TD} font-medium text-text`}>{p.plan}</td>
                  <td className={`${TD} text-muted`}>{BASIS_WORDS[p.basis]}</td>
                  <td className={`${TD} ${NUM}`}>{p.count}</td>
                  <td className={`${TD} ${NUM}`}>{dollars(p.monthlyCents)}</td>
                </tr>
              ))}
              <tr className="bg-surface-elevated/40 font-semibold text-text">
                <td className={TD} colSpan={2}>
                  Total
                </td>
                <td className={`${TD} ${NUM}`}>{mrr.payingCount}</td>
                <td className={`${TD} ${NUM}`}>{dollars(mrr.mrrCents)}</td>
              </tr>
            </Table>
          )}
          <div className="mt-3 space-y-2 text-body-sm text-muted">
            {mrr.prepaidCount > 0 && (
              <p>
                <span className="font-medium text-text">Founding Years are cash up front.</span> {mrr.prepaidCount === 1 ? 'One Space has' : `${mrr.prepaidCount} Spaces have`} paid{' '}
                {dollars(mrr.prepaidUpFrontCents)} in all for the year {FOUNDING_YEAR.yearStartsLabel} to {FOUNDING_YEAR.yearEndsLabel}. That money is already in, and no more arrives from them
                until renewal. Check each prepaid agreement for its renewal date. Per month is each price divided by twelve: {dollars(mrr.prepaidCents)}.
              </p>
            )}
            <p>
              <span className="font-medium text-text">Due to start {FOUNDING_MONTH.firstChargeLabel}:</span>{' '}
              {mrr.foundingMonth.count === 0
                ? 'no Founding Business monthly seats yet.'
                : `${mrr.foundingMonth.count} Founding Business monthly ${mrr.foundingMonth.count === 1 ? 'seat' : 'seats'}, ${dollars(mrr.foundingMonth.monthlyCents)} a month. They are free until then, so they are not counted above.`}
            </p>
            <p>
              <span className="font-medium text-text">Trials:</span>{' '}
              {mrr.trials.count === 0 ? 'none running.' : `${mrr.trials.count} running, worth ${dollars(mrr.trials.monthlyCents)} a month if they all stay. Not counted above.`}
            </p>
            {view.stripe.state === 'ok' && <p>Subscription amounts are the plan price before any coupon.</p>}
          </div>
        </section>

        <section aria-labelledby="paying">
          <SectionHeader id="paying" title="Who pays today" count={paying.length} href="/admin/spaces" />
          {paying.length === 0 ? (
            <EmptyState variant="first-use" icon={Users} title="Nobody pays yet" description="Spaces on a paid plan and members paying for Crew list here." />
          ) : (
            <Table
              caption="Accounts that pay Frequency today"
              head={
                <tr>
                  <th className={TH}>Who</th>
                  <th className={TH}>Plan</th>
                  <th className={TH}>How it is paid</th>
                  <th className={`${TH} text-right`}>Paid up front</th>
                  <th className={`${TH} text-right`}>Per month</th>
                </tr>
              }
            >
              <PayerRows lines={paying} />
            </Table>
          )}
          {waiting.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-body-sm font-medium text-text">Free today, due to start paying</p>
              <Table
                caption="Accounts that are free today and due to start paying"
                head={
                  <tr>
                    <th className={TH}>Who</th>
                    <th className={TH}>Plan</th>
                    <th className={TH}>Why it is free</th>
                    <th className={TH}>First charge</th>
                    <th className={`${TH} text-right`}>Per month then</th>
                  </tr>
                }
              >
                {waiting.map((l) => (
                  <tr key={l.key}>
                    <td className={TD}>
                      <Name name={l.name} href={l.href} />
                    </td>
                    <td className={TD}>{l.plan}</td>
                    <td className={`${TD} text-muted`}>{l.state === 'founding_month' ? `Founding Business, free through ${FOUNDING_MONTH.freeThroughLabel}` : 'Trial'}</td>
                    <td className={TD}>{l.startsAt ? day(l.startsAt) : 'Not known'}</td>
                    <td className={`${TD} ${NUM}`}>{l.monthlyCents === null ? 'Not known' : dollars(l.monthlyCents)}</td>
                  </tr>
                ))}
              </Table>
            </div>
          )}
          {view.compedCount !== null && view.compedCount > 0 && (
            <p className="mt-3 text-body-sm text-muted">
              {view.compedCount} {view.compedCount === 1 ? 'Space is' : 'Spaces are'} on a paid plan at no charge by arrangement. They are not counted as paying.{' '}
              <Link href="/admin/spaces" className="text-text underline underline-offset-2">
                See every Space
              </Link>
            </p>
          )}
        </section>

        <section aria-labelledby="months">
          <SectionHeader id="months" title="What came in, month by month" href="/admin/activity?days=30&show=sale" />
          <Table
            caption="Frequency revenue for the last twelve months"
            head={
              <tr>
                <th className={TH}>Month</th>
                {shownKinds.map((k) => (
                  <th key={k} className={`${TH} text-right`}>
                    {MONEY_KIND_LABEL[k]}
                  </th>
                ))}
                <th className={`${TH} text-right`}>Gross</th>
                <th className={`${TH} text-right`}>Refunds</th>
                <th className={`${TH} text-right`}>Net</th>
              </tr>
            }
          >
            {monthsNewestFirst.map((m) => (
              <tr key={m.key}>
                <td className={`${TD} whitespace-nowrap text-text`}>
                  {m.label}
                  {m.toDate && <span className="text-muted"> so far</span>}
                </td>
                {shownKinds.map((k) => (
                  <td key={k} className={`${TD} ${NUM} ${m.byKind[k] ? '' : 'text-muted'}`}>
                    {dollars(m.byKind[k])}
                  </td>
                ))}
                <td className={`${TD} ${NUM}`}>
                  {dollars(m.grossCents)}
                  {m.cashCents > 0 && <span className="block text-meta text-muted">{dollars(m.cashCents)} by hand</span>}
                </td>
                <td className={`${TD} ${NUM} ${m.refundsCents ? '' : 'text-muted'}`}>{dollars(m.refundsCents)}</td>
                <td className={`${TD} ${NUM} font-semibold text-text`}>{dollars(m.netCents)}</td>
              </tr>
            ))}
            <tr className="bg-surface-elevated/40 font-semibold text-text">
              <td className={TD}>Twelve months</td>
              {shownKinds.map((k) => (
                <td key={k} className={`${TD} ${NUM}`}>
                  {dollars(totals.byKind[k])}
                </td>
              ))}
              <td className={`${TD} ${NUM}`}>
                {dollars(totals.grossCents)}
                {totals.cashCents > 0 && <span className="block text-meta font-normal text-muted">{dollars(totals.cashCents)} by hand</span>}
              </td>
              <td className={`${TD} ${NUM}`}>{dollars(totals.refundsCents)}</td>
              <td className={`${TD} ${NUM}`}>{dollars(totals.netCents)}</td>
            </tr>
          </Table>
          <p className="mt-3 text-body-sm text-muted">
            A payment counts in the month it arrived and a refund in the month it went back, in Pacific time. A Founding Year counts whole in the month it was paid.
          </p>

          {view.cashReceipts.length > 0 && (
            <div className="mt-6">
              <p className="mb-2 flex items-center gap-2 text-body-sm font-medium text-text">
                <HandCoins aria-hidden className="size-4 text-muted" /> Paid by hand, outside Stripe
              </p>
              <Table
                caption="Payments recorded by hand"
                head={
                  <tr>
                    <th className={TH}>Who</th>
                    <th className={TH}>What</th>
                    <th className={TH}>When</th>
                    <th className={`${TH} text-right`}>Amount</th>
                  </tr>
                }
              >
                {view.cashReceipts.map((c) => (
                  <tr key={c.id}>
                    <td className={TD}>
                      <Name name={c.name} href={c.href} />
                    </td>
                    <td className={`${TD} text-muted`}>{c.what}</td>
                    <td className={TD}>{day(c.at)}</td>
                    <td className={`${TD} ${NUM}`}>{dollars(c.cents)}</td>
                  </tr>
                ))}
              </Table>
              <p className="mt-2 text-body-sm text-muted">Stripe never sees these. They are in the table above because someone wrote them on the Space&rsquo;s record. If one is wrong, fix the record.</p>
            </div>
          )}
        </section>

        <section aria-labelledby="space-sales">
          <SectionHeader id="space-sales" title="Sales Spaces made through Frequency" href="/admin/activity?days=30&show=sale" />
          {view.spaceSales.length === 0 ? (
            <p className="text-body-sm text-muted">No Space has sold anything in the last twelve months.</p>
          ) : (
            <Table
              caption="Sales made by Spaces in the last twelve months, and the fee Frequency kept"
              head={
                <tr>
                  <th className={TH}>Kind</th>
                  <th className={`${TH} text-right`}>Sales</th>
                  <th className={`${TH} text-right`}>Paid to Spaces and hosts</th>
                  <th className={`${TH} text-right`}>Fee Frequency kept</th>
                </tr>
              }
            >
              {view.spaceSales.map((s) => (
                <tr key={s.label}>
                  <td className={`${TD} font-medium text-text`}>{s.label}</td>
                  <td className={`${TD} ${NUM}`}>{s.count}</td>
                  <td className={`${TD} ${NUM}`}>{dollars(s.volumeCents)}</td>
                  <td className={`${TD} ${NUM}`}>{dollars(s.feeCents)}</td>
                </tr>
              ))}
            </Table>
          )}
          <p className="mt-3 text-body-sm text-muted">
            This is the Space&rsquo;s money, not Frequency&rsquo;s. It passes through the Frequency Stripe account on its way to them, which is why Stripe&rsquo;s own total is higher than the revenue above.
            Refunded sales are left out.
          </p>
        </section>

        <section aria-labelledby="stopped">
          <SectionHeader id="stopped" title="Who stopped paying" />
          <p className="mb-3 text-body-sm text-text">
            {churn.rate30.kind === 'too_small'
              ? `Churn rate: not enough paying members to be meaningful. ${churn.last30.length} of ${churn.rate30.base} stopped in the last 30 days, and a percentage only says something from ${MIN_CHURN_BASE} paying accounts up.`
              : `Churn rate: ${churn.rate30.percent}% in the last 30 days (${churn.last30.length} of the ${churn.rate30.base} who were paying).`}
          </p>
          {churn.last90.length === 0 ? (
            <EmptyState variant="first-use" icon={UserMinus} title="Nobody stopped paying in the last 90 days" description="A cancelled plan, a lapsed Founder or an agreement that ran out lists here with a link to the Space or the member." />
          ) : (
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-body-sm font-medium text-text">Last 30 days</p>
                {churn.last30.length === 0 ? <p className="text-body-sm text-muted">Nobody.</p> : <StoppedList events={churn.last30} />}
              </div>
              {older90.length > 0 && (
                <div>
                  <p className="mb-2 text-body-sm font-medium text-text">31 to 90 days ago</p>
                  <StoppedList events={older90} />
                </div>
              )}
            </div>
          )}
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {view.trouble ? (
              <>
                <StatCard size="sm" label="Failed payments, 30 days" value={view.trouble.failed30} detail={`${view.trouble.failed90} in 90 days`} href="/admin/site-watch" />
                <StatCard size="sm" label="Disputes, 30 days" value={view.trouble.disputes30} detail={`${view.trouble.disputes90} in 90 days`} href="/admin/site-watch" />
              </>
            ) : (
              <p className="col-span-2 text-body-sm text-muted">Failed payments and disputes are not available right now.</p>
            )}
            <StatCard size="sm" label="Payment late right now" value={mrr.pastDueCount} detail="Still counted as paying while the card retries" href="#paying" />
          </div>
        </section>

        <section aria-labelledby="money-sources">
          <SectionHeader id="money-sources" title="Where these numbers come from" />
          <ul className="list-disc space-y-1.5 pl-5 text-body-sm text-muted">
            <li>
              <span className="text-text">Founding Years and anything paid by hand:</span> our own records (the Founder record on each Space, and hand-recorded agreements). Stripe holds a card Founding Year as a
              free trial until 2028, so Stripe&rsquo;s own MRR reads $0 for them.
            </li>
            <li>
              <span className="text-text">Subscriptions and their amounts:</span>{' '}
              {view.stripe.state === 'ok'
                ? 'Stripe, read live and kept for five minutes. Stripe is the biller, so it wins if our records disagree.'
                : view.stripe.state === 'off'
                  ? 'Stripe is not connected here, so our own records say who pays and the amounts are not known.'
                  : 'Stripe did not answer just now, so our own records say who pays and the amounts are not known. Reload in a minute.'}
            </li>
            <li>
              <span className="text-text">Plan payments by month:</span>{' '}
              {view.stripe.state === 'ok' ? 'paid Stripe invoices, the only record of a renewal.' : 'the first checkout each plan made, from our own records. Renewals and plan refunds are missing until Stripe answers.'}
            </li>
            <li>
              <span className="text-text">Courses, fees on Space sales, domains:</span> our own records of each sale (tickets, orders, donations, tips, domains).
            </li>
            <li>
              <span className="text-text">Who stopped paying:</span> our own records, written when Stripe tells us a plan ended.
            </li>
            <li>
              <span className="text-text">Failed payments and disputes:</span> the Stripe events Site Watch also counts.
            </li>
            {view.stripe.check && (
              <li>
                <span className="text-text">Check against Stripe:</span> Stripe took {dollars(view.stripe.check.stripeCents)} by card in these twelve months, and our records explain {dollars(view.stripe.check.recordedCents)}.{' '}
                {view.stripe.check.months.length === 0
                  ? 'Every month matches.'
                  : `They differ in ${view.stripe.check.months.map((m) => `${monthLabel(m.key)} (Stripe ${dollars(m.stripeCents)}, ours ${dollars(m.recordedCents)})`).join(', ')}. A difference is usually a payment link or a sale our records missed.`}
              </li>
            )}
            <li>Read {new Date(view.generatedAt).toLocaleString('en-US', { timeZone: HOME_TZ, dateStyle: 'medium', timeStyle: 'short' })} Pacific.</li>
          </ul>
        </section>
        {/* The old Insights Finances tab (LIVE-4522): recorded transactions by revenue type, janitor only. */}
        {isJanitor(webRole) && <FinancialsTab />}
      </div>
    </AdminTemplate>
  )
}
