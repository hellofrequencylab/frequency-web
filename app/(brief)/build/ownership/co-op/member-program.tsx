'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/field'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { calculateOwnership, DEFAULTS } from '../ownership-model'
import './member-program.css'

const memberCounts = [100, 1_000, 10_000, 100_000, 1_000_000]
const contribution = 25
const distribution = 100_000
const program = { purchases: 40, price: 150, hosts: 2_800, patronagePct: 50 }
const sales = program.purchases * program.price
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

export function MemberProgram() {
  const [size, setSize] = useState(1)
  const [passes, setPasses] = useState(1)
  const [surplus, setSurplus] = useState(600)
  const members = memberCounts[size]
  const count = members.toLocaleString('en-US')
  // Only the buyer's portion varies. The program sells the same 40 passes in each example.
  const result = calculateOwnership({ ...DEFAULTS, ...program, other: sales - program.hosts - surplus })
  const paid = passes * program.price
  const refund = passes * result.refund

  function reset() {
    setSize(1)
    setPasses(1)
    setSurplus(600)
  }

  return (
    <div className="member-program">
      <section aria-labelledby="collective-title">
        <small>Shared ownership</small>
        <h2 id="collective-title">The cooperative keeps {result.coopPct}%</h2>
        <p>Each new member joins the cooperative directly. Nobody has to sell their place.</p>

        <div className="mp-control">
          <div className="mp-line">
            <label htmlFor="mp-count">Member count</label>
            <strong>{count}</strong>
          </div>
          <Input id="mp-count" variant="seamless" type="range" min={0} max={memberCounts.length - 1}
            value={size} aria-valuetext={count + ' members'} onChange={e => setSize(e.currentTarget.valueAsNumber)} />
          <div className="mp-scale" aria-hidden="true">
            {['100', '1k', '10k', '100k', '1M'].map(label => <span key={label}>{label}</span>)}
          </div>
        </div>

        <dl className="mp-totals" aria-live="polite" aria-atomic="true">
          <div><dt>Total member contributions</dt><dd>{dollars.format(members * contribution)}</dd></div>
          <div><dt>Votes per member</dt><dd>1</dd></div>
          <div><dt>Collective ownership</dt><dd>{result.coopPct}%</dd></div>
        </dl>

        <div className="mp-receipt">
          <span>If owners share {dollars.format(distribution)}</span>
          <strong>{dollars.format(distribution * result.coopPct / 100)}</strong>
          <p>would go to the cooperative. Members could vote to lower Lab prices, fund more sessions or save for next season.</p>
        </div>

        <details>
          <summary>What does my {dollars.format(contribution)} buy?</summary>
          <p>You get one membership and a vote for the fifth director. The cooperative holds the company shares even if you leave. You can’t sell a personal piece of Frequency. There’s no guaranteed return or repayment.</p>
        </details>
      </section>

      <section aria-labelledby="refund-title">
        <small>Program example</small>
        <h2 id="refund-title">Your pass refund</h2>
        <p>The cooperative sells {program.purchases} passes at {dollars.format(program.price)} each. It agrees up front to return half of any surplus to eligible buyers in proportion to their purchases.</p>

        <div className="mp-control">
          <div className="mp-line">
            <span id="mp-passes">Your passes</span>
            <div className="mp-step" role="group" aria-labelledby="mp-passes">
              <button type="button" aria-label="Remove one pass" disabled={!passes} onClick={() => setPasses(passes - 1)}>−</button>
              <strong aria-live="polite">{passes}</strong>
              <button type="button" aria-label="Add one pass" disabled={passes === program.purchases} onClick={() => setPasses(passes + 1)}>+</button>
            </div>
          </div>
          <p className="mp-options">Money left after program costs</p>
          <SegmentedControl className="mp-surplus" label="Money left after program costs" value={String(surplus)}
            onChange={value => setSurplus(Number(value))}
            segments={[0, 600, 1_200].map(amount => ({ value: String(amount), label: dollars.format(amount) }))} />
        </div>

        <div className="mp-receipt" aria-live="polite" aria-atomic="true">
          <span>Your refund</span>
          <strong>{cents.format(refund)}</strong>
          <dl>
            <div><dt>You paid</dt><dd>{cents.format(paid)}</dd></div>
            <div><dt>Cost after refund</dt><dd>{cents.format(paid - refund)}</dd></div>
          </dl>
          <p>{!passes ? 'You keep your vote even if you buy no passes. There’s no purchase to refund.'
            : !surplus ? 'This program covered its costs. There’s no surplus to refund.'
              : 'The cooperative would pay eligible buyers after closing the season’s books.'}</p>
        </div>

        <details>
          <summary>Where does the refund come from?</summary>
          <dl>
            <div><dt>{program.purchases} passes at {dollars.format(program.price)}</dt><dd>{dollars.format(sales)}</dd></div>
            <div><dt>Host pay and other costs</dt><dd>{dollars.format(sales - surplus)}</dd></div>
            <div><dt>Surplus</dt><dd>{dollars.format(surplus)}</dd></div>
            <div><dt>Half for buyers</dt><dd>{dollars.format(result.totalRefund)}</dd></div>
            <div><dt>Refund per pass</dt><dd>{cents.format(result.refund)}</dd></div>
          </dl>
          <p>This refund comes from the program’s own sales. The cooperative pays hosts first and keeps half the surplus. Company distributions and membership contributions stay separate.</p>
        </details>
      </section>
      <div className="mp-line mp-end">
        <p>Both examples are illustrative. Refunds and owner distributions depend on results and approval.</p>
        <button type="button" className="bl-btn bl-ghost" onClick={reset}>Reset examples</button>
      </div>
    </div>
  )
}
