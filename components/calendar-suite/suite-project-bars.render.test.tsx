// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { AdaptedCalendar, SuitePlan } from '@/lib/calendar/planner/adapters'
import type { PlannerData } from '@/lib/calendar/planner/types'
import { SuiteWeek } from './suite-week'
import type { SuiteContext } from './suite-types'
import { useSuiteMoves, type SuiteActions } from './use-suite-moves'

// PROJECTS ON THE WEEK (SCAN-1414): a live project with a due day draws as a bar in the all-day row from
// its start day to its due day, says Overdue in its name, steps back when Done, and a press opens the
// project in Details (the same selection a `?plan=` link makes).

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const own = { id: 's1', role: 'Host' as const, status: 'accepted' as const }
const plan = (id: string, title: string, extra: Partial<SuitePlan>): SuitePlan => ({
  id, title, stage: 'planning', target: 'General', targetLabel: 'General', team: [], spaces: [own], notes: null, ...extra,
})
const PLANS: SuitePlan[] = [
  plan('retreat', 'Spring retreat', { startOn: '2026-12-01', dueOn: '2026-12-03', status: 'on_track' }),
  plan('report', 'Grant report', { dueOn: '2026-11-30', status: 'blocked' }),
  plan('shipped', 'Shipped thing', { dueOn: '2026-12-02', status: 'done' }),
  plan('nodue', 'Someday', { startOn: '2026-12-02' }),
  plan('gone', 'Called off', { stage: 'cancelled', dueOn: '2026-12-02' }),
]
const BASE: AdaptedCalendar = { items: [], tasks: [], plans: PLANS, spaceNames: {} }
const ACTIONS: SuiteActions = { saveEntry: vi.fn(), saveOccurrence: vi.fn(), moveTodo: vi.fn(), setStage: vi.fn() } as unknown as SuiteActions

function Host({ onSelect, hideWorks = false }: { onSelect: (ref: { kind: string; id: string }) => void; hideWorks?: boolean }) {
  const moves = useSuiteMoves({ base: BASE, actions: ACTIONS, canEdit: false })
  const data: PlannerData = { items: [], tasks: [], plans: PLANS, hidden: { works: hideWorks } }
  const ctx: SuiteContext = {
    ownSpaceId: 's1',
    ownName: 'Ocean House',
    today: '2026-12-01',
    spaceNames: {},
    clashes: new Set(),
    teamById: new Map(),
    planById: new Map(PLANS.map((p) => [p.id, p])),
    itemById: new Map(),
    taskById: new Map(),
  }
  return (
    <div className="cal-suite">
      <SuiteWeek data={data} ctx={ctx} sel={null} cursor="2026-12-01" days={7} nowMin={null} sky={[]} dnd={moves.dnd} zoneShort="PST" onSelect={onSelect} />
    </div>
  )
}

let host: HTMLDivElement
let root: Root
function draw(onSelect = vi.fn(), hideWorks = false) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<Host onSelect={onSelect} hideWorks={hideWorks} />))
  return onSelect
}
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const bars = () => Array.from(host.querySelectorAll<HTMLButtonElement>('.cal-pbar'))

describe('projects on the Week', () => {
  it('draws live projects with a due day, and none without one or called off', () => {
    draw()
    expect(bars().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Grant report, due Mon, Nov 30, Overdue',
      'Spring retreat, due Thu, Dec 3, On track',
      'Shipped thing, due Wed, Dec 2, Done',
    ])
  })

  it('spans the start day to the due day in the all-day row', () => {
    draw()
    const retreat = bars().find((b) => b.textContent?.includes('Spring retreat'))!
    // Week of Sun Nov 29: Dec 1 is the third day column, after the gutter.
    expect(retreat.style.gridColumn).toBe('4 / 7')
  })

  it('says Overdue in the danger tone and steps a Done project back', () => {
    draw()
    const late = bars().find((b) => b.textContent?.includes('Grant report'))!
    expect(late.dataset.overdue).toBe('true')
    expect(late.textContent).toContain('Overdue')
    expect(bars().find((b) => b.textContent?.includes('Shipped'))!.dataset.done).toBe('true')
  })

  it('opens the project in Details on a press', () => {
    const onSelect = draw()
    act(() => bars()[1].click())
    expect(onSelect).toHaveBeenCalledWith({ kind: 'plan', id: 'retreat' })
  })

  it('hides with the Works tile', () => {
    draw(vi.fn(), true)
    expect(bars()).toEqual([])
  })
})
