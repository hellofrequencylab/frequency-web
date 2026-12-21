'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/field'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { DEFAULTS, programPatronage, splitSeason, STAGES } from '../ownership-model'
import './seat-examples.css'

// The first stop is the First 500. The rest are sample sizes: the vote and the Commons do not change with them.
const seatCounts = [500, 1_000, 10_000, 100_000, 1_000_000]
const commons = DEFAULTS.commonsPct
// A sample season with nothing owed to Community Shares, which would open later.
const sample = 100_000
const season = splitSeason(sample, commons, DEFAULTS.communityOwed)
// A sample program the cooperative runs itself. It sells the same 40 passes in each example.
const program = { purchases: 40, price: 150, backPct: 50 }
const sales = program.purchases * program.price
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

export function SeatExamples() {
  const [size, setSize] = useState(0)
  const [passes, setPasses] = useState(1)
  const [surplus, setSurplus] = useState(600)
  const count = seatCounts[size].toLocaleString('en-US')
  // Only the buyer's portion varies with the stepper. The surplus buttons change the program's costs.
  const result = programPatronage({ ...program, costs: sales - surplus })
  const paid = passes * program.price
  const back = passes * result.perPurchase

  function reset() {
    setSize(0)
    setPasses(1)
    setSurplus(600)
  }

  return (
    <div className="member-program">
      <section aria-labelledby="commons-title">
        <small>The Commons</small>
        <h2 id="commons-title">The Commons holds {commons}%</h2>
        <p>A cooperative would hold it for everyone with a seat. It is locked: it can never be sold, and it can only grow.</p>

        <div className="mp-control">
          <div className="mp-line">
            <label htmlFor="mp-count">Seatholders</label>
            <strong>{count}</strong>
          </div>
          <Input id="mp-count" variant="seamless" type="range" min={0} max={seatCounts.length - 1}
            value={size} aria-valuetext={count + ' seatholders'} onChange={e => setSize(e.currentTarget.valueAsNumber)} />
          <div className="mp-scale" aria-hidden="true">
            {['500', '1k', '10k', '100k', '1M'].map(label => <span key={label}>{label}</span>)}
          </div>
        </div>

        <dl className="mp-totals" aria-live="polite" aria-atomic="true">
          <div><dt>Votes in the cooperative</dt><dd>{count}</dd></div>
          <div><dt>Votes per seatholder</dt><dd>1</dd></div>
          <div><dt>The Commons</dt><dd>{commons}%</dd></div>
        </dl>
        <p>More seatholders means more votes, never a smaller Commons.</p>

        <div className="mp-receipt">
          <span>If a season leaves {dollars.format(sample)} to split, the People’s Share is</span>
          <strong>{dollars.format(season.people)}</strong>
          <dl>
            <div><dt>Paid to Community Shares first</dt><dd>{dollars.format(season.communityPaid)}</dd></div>
            <div><dt>Back to seatholders as patronage</dt><dd>{dollars.format(season.patronage)}</dd></div>
            <div><dt>Kept in the cooperative</dt><dd>{dollars.format(season.kept)}</dd></div>
          </dl>
          <p>Community Shares would open later, so this sample owes them nothing. Half of the rest goes back to seatholders as patronage, by participation. The other half stays in the cooperative, where seatholders vote to buy more company units for the Commons or to fund local programs. Buying more units is called the ratchet.</p>
        </div>

        <details>
          <summary>What would $25 get me?</summary>
          <p>One seat: one membership in the cooperative and one vote, whatever else you own. Seatholders elect the fifth director, and on a sale the people’s ring votes too. The cooperative holds the Commons for everyone with a seat, and the Commons can never be sold. No payment is promised.</p>
        </details>
        <details>
          <summary>How could the Commons grow?</summary>
          <p>Seatholders can vote to buy more company units with what the cooperative keeps. Money raised through Community Shares would buy new company units for the Commons. And when a Steward leaves, the people’s ring has first right to their units.</p>
          <p>Once the Commons passes {commons}%, the People’s Share rises to match it. In the illustration by role, the Commons holds about {STAGES.yearSeven.commons}% by year seven.</p>
        </details>
        <details>
          <summary>What are Community Shares?</summary>
          <p>A second door beside the seat. It would open later, on terms set with counsel. New shares would open only when the last twelve months of the People’s Share cover what is already owed, with room to spare. That is the Well Rule. Money raised this way buys new company units for the Commons.</p>
        </details>
      </section>

      <section aria-labelledby="patronage-title">
        <small>Program example</small>
        <h2 id="patronage-title">Patronage on a program</h2>
        <p>Say the cooperative runs a local program and sells {program.purchases} passes at {dollars.format(program.price)} each. In this sample it agrees up front to return half of any surplus to the seatholders who bought, in proportion to what they bought.</p>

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
          <span>Your patronage</span>
          <strong>{cents.format(back)}</strong>
          <dl>
            <div><dt>You paid</dt><dd>{cents.format(paid)}</dd></div>
            <div><dt>Cost after patronage</dt><dd>{cents.format(paid - back)}</dd></div>
          </dl>
          <p>{!passes ? 'You keep your vote even if you buy no passes. There’s nothing to return patronage on.'
            : !surplus ? 'This program covered its costs. There’s no surplus to return.'
              : 'Half of this program’s surplus goes back to the seatholders who bought. The other half stays in the cooperative.'}</p>
        </div>

        <details>
          <summary>Where does the patronage come from?</summary>
          <dl>
            <div><dt>{program.purchases} passes at {dollars.format(program.price)}</dt><dd>{dollars.format(sales)}</dd></div>
            <div><dt>Program costs</dt><dd>{dollars.format(sales - surplus)}</dd></div>
            <div><dt>Surplus</dt><dd>{dollars.format(result.surplus)}</dd></div>
            <div><dt>Half for the seatholders who bought</dt><dd>{dollars.format(result.total)}</dd></div>
            <div><dt>Patronage per pass</dt><dd>{cents.format(result.perPurchase)}</dd></div>
          </dl>
          <p>This example covers only the program’s own sales. The cooperative pays the program’s costs first and keeps the other half of the surplus. The People’s Share from the company’s seasons is the other example.</p>
        </details>
      </section>
      <div className="mp-line mp-end">
        <p>Both examples are illustrations. What a season or a program returns depends on results. California counsel and a tax adviser review everything before any money is accepted.</p>
        <button type="button" className="bl-btn bl-ghost" onClick={reset}>Reset examples</button>
      </div>
    </div>
  )
}
