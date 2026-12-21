'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/field'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { EQUITY_VALUE, PURCHASE, founderExample, type Schedule } from './founder-model'
import './founder-program.css'

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const money = dollars.format
const percent = (value: number) => value + '%'

function FounderSteps() {
  return (
    <section className="fp-terms" aria-label="Proposed founder terms">
      <h2>How it works</h2>
      <ol>
        <li>
          <h3>Start with 90 days together</h3>
          <p>Agree on the role, decisions and pay. At the end of the trial, review the fit together. Buying ownership is optional.</p>
        </li>
        <li>
          <h3>Earn up to 10% over three years</h3>
          <p>Once confirmed, the founder gets credit for the first 90 days. They earn more each month they serve through month 36.</p>
        </li>
        <li>
          <h3>Choose whether to buy up to 5%</h3>
          <p>Choose within 12 months of confirmation, in steps of 0.25%. Pay in full or over 12 months. Each payment transfers the portion paid for.</p>
        </li>
      </ol>
      <details>
        <summary>Who qualifies for a founding role?</summary>
        <p>Operating founders lead a core part of Frequency. The board and Women’s Council would approve the role, milestones and available ownership before the trial. An independent reviewer checks the price without the buyer or seller taking part.</p>
      </details>
      <details>
        <summary>What if a founder leaves?</summary>
        <p>They keep the economic rights they earned and paid for. Further earning and unpaid purchases stop. Frequency could negotiate a buyback at independently assessed fair value.</p>
        <p>A board seat follows the role. A contested removal goes to independent review. An heir cannot inherit a vote on the board.</p>
      </details>
    </section>
  )
}

function BuyInRange({ label, value, limits, format, onChange }: {
  label: string
  value: number
  limits: typeof PURCHASE
  format: (value: number) => string
  onChange: (value: number) => void
}) {
  const { min, max, step } = limits
  return (
    <label className="fp-range">
      <span>{label}<strong aria-hidden="true">{format(value)}</strong></span>
      <Input type="range" min={min} max={max} step={step} value={value} aria-valuetext={format(value)}
        onChange={event => onChange(event.currentTarget.valueAsNumber)} />
      <span aria-hidden="true">{format(min)}<span>{format(max)}</span></span>
    </label>
  )
}

export function FounderProgram() {
  const [purchase, setPurchase] = useState(PURCHASE.initial)
  const [equityValue, setEquityValue] = useState(EQUITY_VALUE.initial)
  const [schedule, setSchedule] = useState<Schedule>('monthly')
  const r = founderExample(purchase, equityValue, schedule)
  const { group } = r
  function reset() {
    setPurchase(PURCHASE.initial)
    setEquityValue(EQUITY_VALUE.initial)
    setSchedule('monthly')
  }

  return (
    <div className="fp-program">
      <div className="fp-layout">
        <section className="fp-example" aria-label="Founder buy-in calculator" id="calculator">
          <div className="fp-title">
            <h2>Try a buy-in</h2>
            <button type="button" onClick={reset}>Reset</button>
          </div>
          <BuyInRange label="Amount to buy" value={purchase} limits={PURCHASE} format={percent} onChange={setPurchase} />
          <BuyInRange label="Example company value" value={equityValue} limits={EQUITY_VALUE} format={money} onChange={setEquityValue} />
          <SegmentedControl<Schedule> className="fp-schedule" label="Payment schedule" value={schedule} onChange={setSchedule}
            segments={[{ value: 'monthly', label: '12 months' }, { value: 'full', label: 'Pay in full' }]} />
          <div className="fp-receipt" aria-live="polite" aria-atomic="true">
            <span>{!purchase ? 'No purchase selected' : schedule === 'monthly' ? 'Monthly payment to seller' : 'One payment to seller'}</span>
            <strong>{money(r.payment)}</strong>
            <dl>
              <div><dt>Total purchase</dt><dd>{money(r.total)}</dd></div>
              <div><dt>Earned after 36 months</dt><dd>{percent(r.earned)}</dd></div>
              <div><dt>Purchased once paid</dt><dd>{percent(purchase)}</dd></div>
              <div><dt>Final ownership</dt><dd>{percent(r.ownership)}</dd></div>
            </dl>
            <p>If Frequency then distributed $100,000 to owners, this founder’s share would be {money(r.distribution)}.</p>
          </div>
          <p>At {money(r.pricePerPoint)} per 1%, the original founder sells existing shares. Frequency receives $0 from this sale. This example assumes equal rights to distributions and no financing charges.</p>
        </section>
        <FounderSteps />
      </div>
      <section className="fp-group" aria-labelledby="fp-combined">
        <h2 id="fp-combined">What if four founders join on these terms?</h2>
        <div className="fp-chart" aria-hidden="true">
          <span style={{ flexGrow: group.women }} />
          <span style={{ flexGrow: group.seller }} />
          <span style={{ flexGrow: group.coop }} />
        </div>
        <dl>
          <div><dt>Women operating founders</dt><dd>{percent(group.women)}</dd></div>
          <div><dt>Original founder</dt><dd>{percent(group.seller)}</dd></div>
          <div><dt>Member co-op</dt><dd>{percent(group.coop)}</dd></div>
        </dl>
        <p>Four women each earn 10%{purchase ? ' and buy ' + percent(purchase) : ' through service alone'}. The seller receives <strong>{money(group.proceeds)}</strong> in total. The co-op keeps its 20% through every transfer.</p>
        <p>{group.women > 50 ? 'Women hold a majority.' : group.women === 50 ? 'Women hold exactly half.' : 'Women hold less than half.'}{' '}
          {group.available === 0
            ? 'This reaches the 60% target.'
            : `The seller holds the remaining ${group.available} percentage ${group.available === 1 ? 'point' : 'points'} reserved for future women founders until those shares transfer.`}
          {' '}Six women could also reach 60% by earning 10% each through service alone.
        </p>
      </section>
      <p className="fp-footnote">Planning example only. No money moves and no agreement is created.</p>
    </div>
  )
}
