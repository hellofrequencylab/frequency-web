'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/field'
import { allocate, whole } from './math'
import type { Proposal } from './proposal'

type Model = Proposal['model']
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 })
const usd = (n: number) => dollars.format(n)

const fields = ['Left after bills this season', 'Monthly costs', 'Already saved']
const names = ['Back into Frequency', 'The team', 'Seatholders', 'Care']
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
