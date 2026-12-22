'use client'

import { useState } from 'react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Checkbox } from '@/components/ui/checkbox'

// Five directors: the Janitor, the COO, two the Council appoints, and the fifth, elected by seatholders.
const directors = [
  ['Janitor', 'Product & brand'], ['COO', 'Operations'], ['Council', 'Mission'],
  ['Council', 'Leadership'], ['Seatholders', 'Fifth director'],
] as const
const initial = [true, true, true, true, false]
type Decision = 'sale' | 'budget'

export function BoardVote() {
  const [decision, setDecision] = useState<Decision>('sale')
  const [votes, setVotes] = useState(initial)
  const [council, setCouncil] = useState(true)
  const [seatholders, setSeatholders] = useState(false)
  const yes = votes.filter(Boolean).length
  const protectedVote = decision === 'sale'
  const needed = protectedVote ? 4 : 3
  const missing = []
  if (yes < needed) missing.push((needed - yes) + ' more board vote' + (needed - yes === 1 ? '' : 's'))
  if (protectedVote && !council) missing.push('the Council’s consent')
  if (protectedVote && !seatholders) missing.push('a vote of approval by seatholders')
  const passed = missing.length === 0

  return (
    <section className="seat-vote" aria-label="Practice board vote">
      <div className="seat-heading">
        <h2>Try a <em>vote</em></h2>
        <button type="button" className="seat-reset" onClick={() => {
          setDecision('sale')
          setVotes(initial)
          setCouncil(true)
          setSeatholders(false)
        }}>Reset vote</button>
      </div>
      <SegmentedControl<Decision> label="Decision" className="seat-question" value={decision} onChange={setDecision}
        segments={[{ value: 'sale', label: 'Sell Frequency' }, { value: 'budget', label: 'Set the budget' }]} />
      <p>Choose a director to change their vote. {protectedVote ? 'A sale needs four board votes, the Council’s consent and a vote of seatholders.' : 'A budget needs three board votes.'}</p>
      <div role="group" aria-label="Board votes" className="seat-directors">
        {directors.map(([name, role], i) => (
          <button type="button" key={role} aria-pressed={votes[i]} aria-label={name + ', ' + role + ', vote yes'}
            onClick={() => setVotes(all => all.map((vote, index) => index === i ? !vote : vote))}>
            <svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round">
              <rect x="10" y="5" width="28" height="18" rx="7" />
              <path d="M15 23v6m18-6v6M11 35l-2 8m28-8 2 8" />
              <rect x="5" y="29" width="38" height="6" rx="3" />
            </svg>
            <strong>{name}</strong><span>{role}</span><b>{votes[i] ? 'Yes' : 'No'}</b>
          </button>
        ))}
      </div>
      {protectedVote && <div className="seat-ballots">
        <Checkbox wrapperClassName="seat-check" label="The Council consents" checked={council} onChange={e => setCouncil(e.target.checked)} />
        <Checkbox wrapperClassName="seat-check" label="Seatholders approve" checked={seatholders} onChange={e => setSeatholders(e.target.checked)} />
      </div>}
      <div className="seat-result" role="status" aria-atomic="true" data-pass={passed}>
        <strong>{yes} of 5 in favor · {passed ? 'Passes' : 'On hold'}</strong>
        <p>{passed
          ? protectedVote ? 'The board, the Council and seatholders have all approved this example.' : 'The board has enough votes to adopt this budget.'
          : 'The proposal still needs ' + new Intl.ListFormat('en').format(missing) + '.'}</p>
      </div>
      <p className="seat-note">Practice only. No votes are recorded. A real decision must also meet all legal and owner approval requirements.</p>
    </section>
  )
}
