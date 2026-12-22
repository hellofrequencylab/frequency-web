'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/field'
import { boundAmount, calculateSeason, DEFAULTS, LIMITS, PRESETS, STAGES, type NumericField, type Scenario, type SeasonInputs, type Stage } from './ownership-model'

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 })
const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const money = (value: number) => (Number.isInteger(value) ? dollars : cents).format(value)
const percent = (value: number) => value + '%'
const panels = ['Season', 'Stage', 'People’s Share'] as const
const scenarios: Record<Scenario, string> = { base: 'Base case', loss: 'Loss', thin: 'Tight cash', grow: 'Growth' }
const stages: Record<Stage, string> = { dayOne: 'Day one', seatsFilled: 'Open seats filled', yearSeven: 'Year seven' }
const stageNotes: Record<Stage, string> = {
  dayOne: 'Day one. No other Steward holds units yet.',
  seatsFilled: 'The open Steward seats are filled. That is about 2028. Stewards have earned units by serving and bought more at a fair price.',
  yearSeven: 'Year seven, and every figure is approximate. The Commons has grown, and it can only grow.',
}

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
  update: (patch: Partial<SeasonInputs>) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [min, max] = LIMITS[name]
  const raw = Number(draft)
  const invalid = draft !== null && (draft === '' || raw !== boundAmount(name, raw))
  return (
    <label className="seat-amount">
      <span>{label}{unit && ' (' + unit + ')'}</span>
      <Input type="number" name={name} min={min} max={max} step={1} inputMode="numeric"
        value={draft ?? value} aria-invalid={invalid} aria-describedby={invalid ? name + '-hint' : undefined}
        onChange={(event) => {
          const text = event.target.value
          setDraft(text)
          update({ [name]: boundAmount(name, Number(text)) })
        }}
        onBlur={() => setDraft(null)}
      />
      {invalid && <small id={name + '-hint'}>Using {value}. Enter a whole number from {min} to {max}.</small>}
    </label>
  )
}

export function OwnershipCalculator() {
  const [inputs, setInputs] = useState(DEFAULTS)
  const [active, setActive] = useState<typeof panels[number]>('Season')
  const [picked, setPicked] = useState<Stage | null>('dayOne')
  const update = (patch: Partial<SeasonInputs>) => setInputs(current => ({ ...current, ...patch }))
  const r = calculateSeason(inputs)
  // A stage names who holds what only while the Commons still matches it. Typing a different Commons
  // figure leaves the three moments behind, and the model does not say who holds what in between.
  const stage = picked && STAGES[picked].commons === r.commonsPct ? picked : null
  const byRole = (value: number) => (stage && STAGES[stage].about ? 'about ' : '') + percent(value)
  const plan: Record<typeof panels[number], Panel> = {
    Season: {
      title: 'What does a season leave to split?',
      fields: [
        ['revenue', 'Revenue', '$'], ['costs', 'Costs including pay', '$'], ['tax', 'Taxes', '$'],
        ['cash', 'Closing cash after costs', '$'],
      ],
      metric: 'Left to split',
      value: money(r.split),
      rows: [
        ['After-tax earnings', money(r.earnings)], ['Reserve: three months of costs', money(r.reserve)],
        ['Cash above the reserve', money(r.freeCash)], ['Goes to the reserve first', money(r.toReserve)],
        ['Reinvest · ' + percent(r.reinvestPct), money(r.reinvest)],
        ['Builders · ' + percent(r.buildersPct), money(r.builders)],
        ['People’s Share · ' + percent(r.peoplePct), money(r.people)],
        ['Care · ' + percent(r.carePct), money(r.care)],
      ],
      note: r.earnings <= 0 ? 'This season lost money. Nothing is split.'
        : r.split === 0 ? 'The reserve takes everything this season. A season can earn money and still split nothing.'
        : 'The reserve is filled first. The rest is split four ways. Builders’ money goes out two ways: part by units and part in equal shares to each active Steward. That proportion isn’t set yet. Care goes to the Foundation, directed by the Council.',
    },
    Stage: {
      title: 'Who holds what, and when?',
      fields: [['commonsPct', 'The Commons', '%']],
      metric: 'The Commons',
      value: byRole(r.commonsPct),
      rows: [
        ...(stage ? [
          ['The Janitor', byRole(STAGES[stage].janitor)], ['Other Stewards', byRole(STAGES[stage].stewards)],
        ] satisfies Results : []),
        ['People’s Share of the split', percent(r.peoplePct)], ['Builders’ share of the split', percent(r.buildersPct)],
        ['Reinvest', percent(r.reinvestPct)], ['Care', percent(r.carePct)],
      ],
      note: (stage ? stageNotes[stage] : 'Your own figure for the Commons. It is locked at 25% and can only grow.') +
        ' The People’s Share rises to match the Commons once the Commons passes 25%. This sample takes the rise from the Builders’ share, and that choice is still open. Who holds what is an illustration, not a promise.',
    },
    'People’s Share': {
      title: 'Where does the People’s Share go?',
      fields: [['communityOwed', 'Owed to Community Shares this season', '$']],
      metric: 'Patronage back to seatholders',
      value: money(r.patronage),
      rows: [
        ['The People’s Share · ' + percent(r.peoplePct), money(r.people)],
        ['Paid to Community Shares first', money(r.communityPaid)],
        ['Back to seatholders as patronage', money(r.patronage)],
        ['Kept in the cooperative', money(r.kept)],
        ...(r.communityShort > 0 ? [['Owed but not covered this season', money(r.communityShort)]] satisfies Results : []),
      ],
      note: (r.split === 0 ? 'Nothing is left to split this season, so the People’s Share is empty.'
        : r.communityShort > 0 ? 'The People’s Share doesn’t cover what is owed this season, so nothing is left for patronage or for the cooperative.'
        : 'What is owed to Community Shares is paid first. Half of what’s left goes back to seatholders as patronage, by participation. The rest stays in the cooperative, where seatholders vote to buy more company units for the Commons or to fund local programs.') +
        ' Community Shares would open later, on terms set with counsel. This view takes a plain dollar amount and sets no terms.',
    },
  }
  return (
    <div className="seat-tool">
      <div className="seat-controls">
        <div role="group" aria-label="Calculator view">
          {panels.map(name => <button type="button" key={name} aria-pressed={name === active} onClick={() => setActive(name)}>{name}</button>)}
        </div>
        <button type="button" className="seat-reset" onClick={() => { setInputs(DEFAULTS); setActive('Season'); setPicked('dayOne') }}>Reset all</button>
      </div>
      {panels.map(name => {
        const panel = plan[name]
        return (
          <div className="seat-panel" key={name} data-active={active === name}>
            <div>
              <small className="seat-print-name">The Fifth Seat · {name}</small>
              <h3>{panel.title}</h3>
              {name === 'Season' && (
                <div role="group" aria-label="Season examples">
                  {(Object.keys(scenarios) as Scenario[]).map(key => (
                    <button type="button" key={key} onClick={() => update(PRESETS[key])}
                      aria-pressed={Object.entries(PRESETS[key]).every(([k, v]) => inputs[k as NumericField] === v)}>
                      {scenarios[key]}
                    </button>
                  ))}
                </div>
              )}
              {name === 'Stage' && (
                <div role="group" aria-label="Stage examples">
                  {(Object.keys(stages) as Stage[]).map(key => (
                    <button type="button" key={key} aria-pressed={stage === key}
                      onClick={() => { setPicked(key); update({ commonsPct: STAGES[key].commons }) }}>
                      {stages[key]}
                    </button>
                  ))}
                </div>
              )}
              <div className="seat-fields">
                {panel.fields.map(field => <Amount key={field[0]} field={field} value={inputs[field[0]]} update={update} />)}
              </div>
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
      <p className="seat-hint">All three views share your numbers. Switching views keeps your edits until you reset or leave.</p>
    </div>
  )
}
