import { HOME_TZ } from '@/lib/time/home-zone'
import { SectionHeader } from '@/components/ui/section-header'
import { Badge } from '@/components/ui/badge'
import { ProgressTrack } from '@/components/ui/progress-track'
import { dollars, monthLabel } from '@/lib/ops/money-core'
import { loadStartupSplit, type PayeeAccountState } from '@/lib/billing/startup-split'

// /admin/money, the start-up split (LIVE-3870): each month, what Frequency keeps is split 50/50 between
// Daniel and Emily until each has $5,000; the rest stays in the account. Rebuilt from Stripe on every
// read: who is owed what, per month, from which payments, and what was actually paid.

const TH = 'px-4 py-2.5 font-medium'
const TD = 'px-4 py-2.5'
const NUM = 'text-right tabular-nums'

const ACCOUNT_WORDS: Record<PayeeAccountState, string> = {
  ready: 'Stripe connected',
  not_connected: 'Stripe not connected yet',
  not_ready: 'Stripe still setting up',
}

const day = (ms: number) => new Date(ms).toLocaleDateString('en-US', { timeZone: HOME_TZ, month: 'short', day: 'numeric' })

export async function StartupSplitSection() {
  const ledger = await loadStartupSplit()
  return (
    <section aria-labelledby="startup-split">
      <SectionHeader id="startup-split" title="Start-up split, Daniel and Emily" />
      {ledger === null ? (
        <p className="text-body-sm text-muted">Stripe is not connected here, so the split cannot be read.</p>
      ) : ledger === 'unreadable' ? (
        <p className="text-body-sm text-muted">Stripe did not answer just now. Reload in a minute.</p>
      ) : (
        <div className="space-y-4">
          <p className="text-body-sm text-text">
            Each month, what Frequency keeps {ledger.basis === 'after_fees' ? 'after Stripe fees and refunds' : 'after refunds, before Stripe fees'} is split equally until each person has{' '}
            {dollars(ledger.capPerPayeeCents)}. Anything above {dollars(ledger.capPerPayeeCents * 2)} stays in the Frequency account. Counting from{' '}
            {new Date(ledger.startsAtMs).toLocaleDateString('en-US', { timeZone: HOME_TZ, dateStyle: 'medium' })}.{' '}
            {ledger.live ? (
              <Badge tone="success" size="sm">Paying out</Badge>
            ) : (
              <Badge tone="warning" size="sm">Not paying out yet: amounts are recorded, nothing moves</Badge>
            )}
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            {ledger.payees.map((p) => (
              <div key={p.key} className="rounded-card border border-border bg-surface px-4 py-3">
                <p className="font-medium text-text">{p.name}</p>
                <p className="text-body-sm text-muted">
                  {p.paysOut ? ACCOUNT_WORDS[p.account] : 'Share stays in the Frequency account'}
                  {p.owedCents > 0 && <span className="text-text">. Owed: {dollars(p.owedCents)}</span>}
                </p>
              </div>
            ))}
          </div>

          {ledger.months.length === 0 ? (
            <p className="text-body-sm text-muted">No payment has counted yet. The first one shows here the day it lands in Stripe.</p>
          ) : (
            ledger.months.map((m) => {
              const percent = Math.round((m.perPayeeCents / m.capCents) * 100)
              const rows = m.payments.filter((r) => r.countedCents > 0 || ledger.paid[r.chargeId])
              return (
                <div key={m.key} className="space-y-2">
                  <p className="text-body-sm font-medium text-text">
                    {monthLabel(m.key)}: {dollars(m.countedCents)} counted, {dollars(m.perPayeeCents)} each of {dollars(m.capCents)}, {dollars(m.staysCents)} stays in the account
                  </p>
                  <ProgressTrack value={percent} label={`${monthLabel(m.key)}: ${percent}% of the monthly cap reached`} />
                  <div className="overflow-x-auto rounded-card border border-border bg-surface">
                    <table className="w-full text-body-sm">
                      <caption className="sr-only">{`Start-up split payments for ${monthLabel(m.key)}`}</caption>
                      <thead className="bg-surface-elevated/60 text-left text-meta text-muted">
                        <tr>
                          <th className={TH}>Payment</th>
                          <th className={TH}>Arrived</th>
                          <th className={`${TH} text-right`}>Counted</th>
                          {ledger.payees.map((p) => (
                            <th key={p.key} className={`${TH} text-right`}>
                              {p.name.split(' ')[0]}: share / paid
                            </th>
                          ))}
                          <th className={`${TH} text-right`}>Stays</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {rows.map((r) => (
                          <tr key={r.chargeId}>
                            <td className={TD}>
                              <span className="text-text">{r.label ?? 'Payment'}</span>
                              <span className="block text-meta text-muted">{r.chargeId}</span>
                            </td>
                            <td className={TD}>{day(r.createdMs)}</td>
                            <td className={`${TD} ${NUM}`}>{dollars(r.countedCents)}</td>
                            {ledger.payees.map((p) => (
                              <td key={p.key} className={`${TD} ${NUM}`}>
                                {dollars(r.shares[p.key] ?? 0)} / {p.paysOut ? dollars(ledger.paid[r.chargeId]?.[p.key] ?? 0) : 'kept'}
                              </td>
                            ))}
                            <td className={`${TD} ${NUM}`}>{dollars(r.staysCents)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            })
          )}
          <p className="text-body-sm text-muted">
            Read live from Stripe. Each payout is a Stripe transfer tagged with the payment it came from, so this table and Stripe always agree. A share is paid only into the
            person&rsquo;s own connected Stripe; until then it is owed here and goes to no one else. A refund in the same month lowers that payment&rsquo;s share and takes the
            difference back.
          </p>
        </div>
      )}
    </section>
  )
}
