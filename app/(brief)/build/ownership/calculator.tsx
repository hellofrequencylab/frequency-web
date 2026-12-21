'use client'

import { useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { calculateOwnership, DEFAULTS, LIMITS, PRESETS, type NumericField, type OwnershipInputs, type Scenario } from './ownership-model'

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 })
const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const money = (value: number) => (Number.isInteger(value) ? dollars : cents).format(value)
const percent = (value: number) => value + '%'
const panels = ['Platform', 'Visits', 'Ownership', 'Program'] as const
const scenarios: Record<Scenario, string> = { base: 'Base case', loss: 'Loss', thin: 'Tight cash', grow: 'Growth' }

type Field = [NumericField, string, ('$' | '%')?]
type Results = [string, string | number][]
type Panel = {
  title: string
  fields: Field[]
  metric: string
  value: string | number
  rows: Results
  note: string
}

function Amount({ field: [name, label, unit], value, update }: {
  field: Field
  value: number
  update: (patch: Partial<OwnershipInputs>) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [min, max] = LIMITS[name]
  const raw = Number(draft)
  const invalid = draft !== null && (draft === '' || raw < min || raw > max || !Number.isInteger(raw))
  return (
    <label className="seat-amount">
      <span>{label}{unit && ' (' + unit + ')'}</span>
      <Input type="number" name={name} min={min} max={max} step="1" inputMode="numeric"
        value={draft ?? value} aria-invalid={invalid} aria-describedby={invalid ? name + '-hint' : undefined}
        onChange={(event) => {
          const text = event.target.value
          setDraft(text)
          update({ [name]: Math.max(min, Math.min(max, Math.trunc(Number(text)))) })
        }}
        onBlur={() => setDraft(null)}
      />
      {invalid && <small id={name + '-hint'}>Using {value}. Enter a whole number from {min} to {max}.</small>}
    </label>
  )
}

export function PrintButton() {
  return <button type="button" className="bl-btn bl-ghost" onClick={() => window.print()}>Print / Save PDF</button>
}

export function OwnershipCalculator() {
  const [inputs, setInputs] = useState(DEFAULTS)
  const [active, setActive] = useState<typeof panels[number]>('Platform')
  const update = (patch: Partial<OwnershipInputs>) => setInputs(current => ({ ...current, ...patch }))
  const r = calculateOwnership(inputs)
  const plan: Record<typeof panels[number], Panel> = {
    Platform: {
      title: 'What can Labs distribute?',
      fields: [
        ['revenue', 'Platform revenue', '$'], ['costs', 'Costs including pay', '$'], ['tax', 'Taxes', '$'],
        ['cash', 'Closing cash after costs', '$'], ['reserve', 'Required reserve', '$'], ['retainPct', 'Keep in Labs', '%'],
      ],
      metric: 'Total dividend',
      value: money(r.dividend),
      rows: [
        ['After-tax earnings', money(r.earnings)], ['Cash above reserve', money(r.freeCash)], ['Available before retention', money(r.capacityToPay)],
        ['Kept from available funds', money(r.held)], ['Women founders', money(r.women)], ['Daniel', money(r.daniel)],
        ['Cooperative · ' + percent(r.coopPct), money(r.coop)], ...(r.outsidePct ? [['Other owners', money(r.outside)] as [string, string]] : []),
      ],
      note: !inputs.approved ? 'No dividend was approved. Available funds stay in Labs.'
        : r.earnings <= 0 ? 'There are no positive earnings to distribute this season.'
        : r.freeCash <= 0 ? 'The reserve uses all available cash. Even a profitable season can pay out zero.'
        : 'Use the smaller of earnings and cash above reserve. Retain the chosen share, then divide the rest by ownership. Any spare cents stay in Labs.',
    },
    Visits: {
      title: 'How many people can return?',
      fields: [
        ['setAsidePct', 'Cooperative costs & tax', '%'], ['sponsor', 'Sponsor funding', '$'],
        ['visitPrice', 'Cost per visit', '$'], ['capacity', 'Available pairs'], ['members', 'Members'],
      ],
      metric: 'People with two places each',
      value: r.pairs,
      rows: [
        ['Cooperative dividend', money(r.coop)], ['After cooperative costs', money(r.netCoop)], ['Budget with sponsor', money(r.budget)],
        ['Two visits each', money(r.pairCost)], ['Total visits', r.visits], ['Unspent funds', money(r.unused)], ['Instead, per member¹', money(r.perMember)],
      ],
      note: '¹ For comparison only. Divide the net dividend among members instead of funding places. Sponsor money is restricted to visits. The pilot can run on $1,000 of sponsorship alone.',
    },
    Ownership: {
      title: 'Would women still own a majority?',
      fields: [['dilutionPct', 'New investor stake after issuance', '%']],
      metric: 'Direct ownership by women',
      value: percent(r.womenPct),
      rows: [
        ['Daniel', percent(r.danielPct)], ['Cooperative', percent(r.coopPct)], ['Other owners', percent(r.outsidePct)],
        ['Women in founding board seats', ['none', 'replace'].includes(inputs.departure) ? '3 of 5' : '2 of 5'],
        ['Cooperative dividend', money(r.coop)],
      ],
      note: (r.womenPct > 50 ? 'Women retain an economic majority. ' : 'Pause. A 50% stake or less loses the majority. ') +
        (!['none', 'replace'].includes(inputs.departure) ? 'One board seat still needs a successor. ' : '') +
        'Apply the departure first, then dilute all remaining holders equally. This tests stakes only. Update cash separately for any buyback.',
    },
    Program: {
      title: 'Could a member get money back?',
      fields: [
        ['purchases', 'Eligible purchases'], ['price', 'Price per purchase', '$'], ['hosts', 'Host pay', '$'],
        ['other', 'Other program costs', '$'], ['patronagePct', 'Return to patrons', '%'],
      ],
      metric: 'Potential refund per purchase',
      value: money(r.refund),
      rows: [
        ['Local program sales', money(r.sales)], ['Surplus after costs', money(r.surplus)], ['Break-even purchases', r.breakEven],
        ['All refunds', money(r.totalRefund)], ['Program balance', money(r.balance)],
      ],
      note: 'Separate from Labs and sponsored visits. This assumes equal eligible net purchases and a refund rule agreed in advance. Only a positive surplus can fund a refund. A deficit needs separate cover.',
    },
  }
  return (
    <div className="seat-tool">
      <div className="seat-controls">
        <div role="group" aria-label="Calculator view">
          {panels.map(name => <button type="button" key={name} aria-pressed={name === active} onClick={() => setActive(name)}>{name}</button>)}
        </div>
        <button type="button" className="seat-reset" onClick={() => { setInputs(DEFAULTS); setActive('Platform') }}>Reset all</button>
      </div>
      {panels.map(name => {
        const panel = plan[name]
        return (
          <div className="seat-panel" key={name} data-active={active === name}>
            <div>
              <small className="seat-print-name">The Fifth Seat · {name}</small>
              <h3>{panel.title}</h3>
              {name === 'Platform' && (
                <div role="group" aria-label="Platform examples">
                  {(Object.keys(scenarios) as Scenario[]).map(key => (
                    <button type="button" key={key} onClick={() => update(PRESETS[key])}
                      aria-pressed={Object.entries(PRESETS[key]).every(([k, v]) => inputs[k as keyof OwnershipInputs] === v)}>
                      {scenarios[key]}
                    </button>
                  ))}
                </div>
              )}
              {name === 'Ownership' && (
                <label className="seat-amount">
                  <span>If a woman founder leaves</span>
                  <Select value={inputs.departure} onChange={e => update({ departure: e.target.value as OwnershipInputs['departure'] })}>
                    <option value="none">No departure</option>
                    <option value="retains">Leaves the board and keeps her shares</option>
                    <option value="transfer">Sells her stake to a man</option>
                    <option value="redeem">Labs buys and retires her stake</option>
                    <option value="replace">A woman succeeds her and buys her stake</option>
                  </Select>
                </label>
              )}
              <div className="seat-fields">
                {panel.fields.map(field => <Amount key={field[0]} field={field} value={inputs[field[0]]} update={update} />)}
              </div>
              {name === 'Platform' && (
                <Checkbox wrapperClassName="seat-check" label="Dividend approved" checked={inputs.approved} onChange={e => update({ approved: e.target.checked })} />
              )}
            </div>
            <div className="seat-receipt">
              <div aria-live={name === active ? 'polite' : 'off'} aria-atomic="true">
                <small>{panel.metric}</small><strong>{panel.value}</strong>
              </div>
              <dl>{panel.rows.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
              <p>{panel.note}</p>
            </div>
          </div>
        )
      })}
      <p className="seat-hint">Platform, Visits and Ownership share your assumptions. Program stands alone. Switching views keeps your edits until you reset or leave.</p>
    </div>
  )
}
