'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/field'
import { allocate, estimate, whole } from './math'
import type { Proposal } from './proposal'

type Model = Proposal['model']
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 })
const usd = (n: number) => dollars.format(n)
const shares = (n: number) => n === 1 ? '1 share' : n.toLocaleString('en-US') + ' shares'

export function Personal({ unit }: Pick<Model, 'unit'>) {
  const [count, choose] = useState(1)
  return (
    <aside className="fp-card">
      <span className="bl-tag">Try an example</span>
      <h3>{usd(unit)} per share</h3>
      <div className="fp-pick" role="group" aria-label="Example quantity">
        {[1, 4, 10].map((n) => (
          <button key={n} type="button" aria-pressed={count === n} onClick={() => choose(n)}>{shares(n)}</button>
        ))}
      </div>
      <div className="fp-line" aria-live="polite"><span>{shares(count)} × {usd(unit)}</span><strong>{usd(unit * count)}</strong></div>
      <p>One person, one vote. You’d help choose the fifth director, however many shares you hold.</p>
    </aside>
  )
}

export function Business({ plans, unit }: Pick<Model, 'plans' | 'unit'>) {
  const [active, setActive] = useState(0)
  const [extra, change] = useState('0')
  const plan = plans[active]
  const example = estimate(plan.annual, unit, extra)
  const n = whole(extra)
  const count = n ?? 0
  return (
    <aside className="fp-card">
      <span className="bl-tag">Founding Year example</span>
      <div className="fp-pick" role="group" aria-label="Subscription plan">
        {plans.map((p, i) => (
          <button type="button" key={p.name} aria-pressed={active === i} onClick={() => setActive(i)}>{p.name}</button>
        ))}
      </div>
      <div className="fp-line"><span>Full year with one share</span><strong>{usd(plan.annual)}</strong></div>
      <p>{plan.summary}</p>
      <label htmlFor="fp-extra">Extra shares at {usd(unit)} each</label>
      <div className="fp-step">
        <button type="button" aria-label="Remove one extra share" disabled={!count} onClick={() => change(String(count - 1))}>−</button>
        <Input id="fp-extra" value={extra} inputMode="numeric" aria-invalid={!example} onFocus={(e) => e.currentTarget.select()} onChange={(e) => change(e.target.value)} />
        <button type="button" aria-label="Add one extra share" disabled={n === null || !estimate(plan.annual, unit, String(count + 1))} onClick={() => change(String(count + 1))}>+</button>
      </div>
      <div aria-live="polite" aria-atomic="true">
        {example ? (
          <>
            <div className="fp-line"><span>Total shares</span><b>{shares(example.count)}</b></div>
            <div className="fp-line"><span>Extra cost</span><b>{usd(example.cost)}</b></div>
            <div className="fp-line"><span>Year + extras</span><strong>{usd(example.total)}</strong></div>
          </>
        ) : <p>Enter a whole number from 0 to 999,999,999.</p>}
      </div>
      <small>Shares still need approval. Current plans cover software only.</small>
    </aside>
  )
}

const fields = ['Left after bills this season', 'Monthly costs', 'Already saved']
const names = ['Back into Frequency', 'Team', 'Community', 'Care']
const presets = ['Save some', 'Already saved', 'Tight season']

export function Season({ months, split, examples }: Pick<Model, 'months' | 'split' | 'examples'>) {
  const [values, setValues] = useState(() => examples[0].map(String))
  const result = allocate(values, months, split)
  return (
    <div className="fp-grid fp-season">
      <div>
        <div role="group" className="fp-pick" aria-label="Example season">
          {examples.map((row, i) => (
            <button key={presets[i]} type="button" aria-pressed={row.every((v, j) => v === whole(values[j]))}
              onClick={() => setValues(row.map(String))}>{presets[i]}</button>
          ))}
        </div>
        {fields.map((label, i) => (
          <div key={label}>
            <label htmlFor={'fp-field-' + i}>{label} ($)</label>
            <Input id={'fp-field-' + i} inputMode="numeric" value={values[i]} aria-invalid={whole(values[i]) === null}
              onFocus={(e) => e.currentTarget.select()} onChange={(e) => setValues(values.map((v, j) => i === j ? e.target.value : v))} />
          </div>
        ))}
        <button type="button" className="fp-reset" onClick={() => setValues(examples[0].map(String))}>Reset example</button>
      </div>
      <div className="fp-card" aria-live="polite" aria-atomic="true">
        {result ? (
          <>
            <div className="fp-line"><span>{months} months of costs</span><b>{usd(result.target)}</b></div>
            <div className="fp-line"><span>Added to savings</span><b>{usd(result.added)}</b></div>
            <div className="fp-line"><span>Left to share</span><strong>{usd(result.available)}</strong></div>
            {names.map((label, i) => <div className="fp-line" key={label}><span>{label} · {split[i]}%</span><b>{usd(result.cents[i] / 100)}</b></div>)}
            <p>{result.remaining > 0 ? 'We still need ' + usd(result.remaining) + ' to cover the reserve.' : 'The reserve is covered.'}</p>
          </>
        ) : <p>Enter whole dollars from 0 to 999,999,999. If costs exceeded earnings, enter zero for the first amount.</p>}
      </div>
    </div>
  )
}
