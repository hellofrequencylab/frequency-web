'use client'

import { useState } from 'react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { DEFAULTS, SPLIT, STAGES, type Stage } from '../ownership-model'
import './steward-units.css'

// The three moments of the units table, by role. There is no price here and nothing to buy: the reader
// steps through who holds what, and the figures come from the model file.
const moments: { value: Stage; label: string }[] = [
  { value: 'dayOne', label: 'Day one' },
  { value: 'seatsFilled', label: 'Open seats filled' },
  { value: 'yearSeven', label: 'Year seven' },
]
const when: Record<Stage, string> = { dayOne: 'Day one', seatsFilled: 'About 2028', yearSeven: 'Year seven' }
const notes: Record<Stage, string> = {
  dayOne: 'The Janitor started Frequency, and no other Steward holds units yet.',
  seatsFilled: 'The open Steward seats are filled. Stewards have earned builder units by serving and bought more at a fair price.',
  yearSeven: 'Every figure here is approximate. The Commons has grown, and it can only grow.',
}
const rings = [['janitor', 'The Janitor'], ['stewards', 'Other Stewards'], ['commons', 'The Commons']] as const

function StewardSteps() {
  return (
    <section className="fp-terms" aria-label="Proposed Steward terms">
      <h2>How it works</h2>
      <ol>
        <li>
          <h3>Take an open Steward seat</h3>
          <p>The Council appoints Stewards and can remove them. Women are invited first. The open seats close when they are filled or at the end of 2027.</p>
        </li>
        <li>
          <h3>Earn units by serving, and buy more</h3>
          <p>Stewards earn builder units by serving. They can buy more at a fair price. An independent reviewer sets that price.</p>
        </li>
        <li>
          <h3>Share in each season</h3>
          <p>After the reserve is filled, {SPLIT.builders}% of what is left goes to the builders while the Commons holds {DEFAULTS.commonsPct}%. Part goes out by units and part in equal shares to each active Steward. That proportion isn’t set yet.</p>
        </li>
      </ol>
      <details>
        <summary>What does an open Steward seat carry?</summary>
        <p>A name in the Living Charter, a permanent mark on the holder’s profile, a vote in the Steward circle, and first right to buy units the Janitor releases through the Spiral.</p>
      </details>
      <details>
        <summary>What if a Steward leaves?</summary>
        <p>Their units are bought back at fair value. The people’s ring has first right to them, so units come home. A vote is never inherited.</p>
      </details>
    </section>
  )
}

export function StewardUnits() {
  const [moment, setMoment] = useState<Stage>('dayOne')
  const stage = STAGES[moment]
  const held = (value: number) => (stage.about ? 'about ' : '') + value + '%'

  return (
    <div className="fp-program">
      <div className="fp-layout">
        <section className="fp-example" aria-label="Units over time" id="units">
          <h2>Step through the units</h2>
          <SegmentedControl<Stage> className="fp-schedule" label="Moment" value={moment} onChange={setMoment} segments={moments} />
          <div className="fp-receipt" aria-live="polite" aria-atomic="true">
            <span>Who holds the units</span>
            <strong>{when[moment]}</strong>
            <div className="fp-chart" aria-hidden="true">
              {rings.filter(([ring]) => stage[ring] > 0).map(([ring]) => <span key={ring} data-ring={ring} style={{ flexGrow: stage[ring] }} />)}
            </div>
            <dl>
              {rings.map(([ring, label]) => <div key={ring} data-ring={ring}><dt>{label}</dt><dd>{held(stage[ring])}</dd></div>)}
            </dl>
            <p>{notes[moment]}</p>
          </div>
          <p>An illustration by role, not a promise. The Keeper Share sits beside these as one unit. It carries control and no money.</p>
        </section>
        <StewardSteps />
      </div>
      <p className="fp-footnote">Planning example only. No money moves and no agreement is created. California counsel and a tax adviser review everything before any money is accepted.</p>
    </div>
  )
}
