// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { buildBoard } from '@/lib/calendar/planner/board'
import type { PlannerData } from '@/lib/calendar/planner/types'
import { buildDealColumns, type ProjectDeal } from '@/lib/crm/project-deals'

// SCAN-1410 (ADR-2001): deals are projects too. Where the Space runs CRM, the Projects page shows a Deals
// chip and a Deals board under All, and a deal opens in the side drawer by `?deal=`. Without CRM there is
// no Deals chip.

const nav = vi.hoisted(() => ({ search: '', push: vi.fn(), refresh: vi.fn() }))
const writes = vi.hoisted(() => ({ toggle: vi.fn(async () => ({ data: undefined })), update: vi.fn(async () => ({ data: undefined })), move: vi.fn(async () => ({ data: undefined })) }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh }),
  useSearchParams: () => new URLSearchParams(nav.search),
}))
vi.mock('../calendar/plan-actions', () => ({
  saveSpacePlan: vi.fn(async () => ({ data: { id: 'new' } })),
  savePlaybook: vi.fn(async () => ({ data: undefined })),
  startPlanFromPlaybook: vi.fn(async () => ({ data: { id: 'from-book' } })),
}))
vi.mock('../calendar/plan-drawer', () => ({ PlanDrawer: () => null }))
vi.mock('../../crm/deal-actions', () => ({ updateSpaceDeal: writes.update, toggleSpaceDealTask: writes.toggle }))
vi.mock('../../crm/stage-actions', () => ({ moveSpaceDeal: writes.move }))

import { PlansPlace } from './plans-place'

const own = { id: 's', role: 'Host' as const, status: 'accepted' as const }
const data: PlannerData = {
  plans: [{ id: 'retreat', title: 'Spring retreat', stage: 'planning', target: 'Event', team: [], spaces: [own] }],
  items: [{ id: 'a', title: 'a', kind: 'planning', date: '2026-12-12', startMin: null, durMin: 60, plan: 'retreat' }],
  tasks: [],
}
const deal: ProjectDeal = {
  id: 'd1', title: 'Wellness retreat booking', contactName: 'Sam Lee', value: 1200, currency: 'USD', status: 'open', stageId: 'talk',
  ownerId: 'ana', ownerName: 'Ana Ruiz', expectedCloseDate: '2026-12-20', closedAt: null,
  todos: [{ id: 't1', title: 'Send the proposal', dueAt: '2026-12-05T00:00:00Z', done: false }], href: '/spaces/meld/crm/deals/d1',
}
const stages = [
  { id: 'lead', name: 'Lead', sort_order: 1, kind: 'open' as const },
  { id: 'talk', name: 'Talking', sort_order: 2, kind: 'open' as const },
]
const deals = { columns: buildDealColumns(stages, [deal], new Date('2026-12-01T00:00:00Z')), stages, readOnly: false }

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  nav.search = ''
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  document.body.innerHTML = ''
})

function draw(withDeals = true) {
  act(() =>
    root.render(
      <PlansPlace
        slug="meld"
        columns={buildBoard(data, '2026-11-29', 's')}
        kindById={{ retreat: 'event' }}
        plans={[]}
        pencilByPlan={{}}
        playbooks={[]}
        team={[{ id: 'ana', name: 'Ana Ruiz', avatarUrl: null }]}
        deals={withDeals ? deals : null}
      />,
    ),
  )
}
const chips = () => Array.from(host.querySelectorAll('[aria-label="Kind of project"] button')).map((b) => b.textContent)

describe('deals on the Projects page', () => {
  it('shows the Plans and, below them, the deals by stage under All', () => {
    draw()
    expect(chips()).toContain('Deals')
    expect(host.querySelector('[aria-label="Projects by stage"]')).not.toBeNull()
    const board = host.querySelector('[aria-label="Deals by stage"]')!
    expect(board.querySelector('section[aria-label^="Talking"]')!.textContent).toContain('Wellness retreat booking')
    expect(board.textContent).toContain('0 of 1 to-dos done')
  })

  it('keeps only the deals under the Deals chip', () => {
    nav.search = 'kind=deals'
    draw()
    expect(host.textContent).toContain('Wellness retreat booking')
    expect(host.textContent).not.toContain('Spring retreat')
  })

  it('opens a deal in the side drawer by ?deal= and ticks a to-do in place', async () => {
    const pushState = vi.spyOn(window.history, 'pushState')
    draw()
    const card = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Wellness retreat booking'))!
    act(() => card.click())
    expect(pushState).toHaveBeenCalledWith({ fqPlan: 'd1' }, '', '/spaces/meld/settings/plans?deal=d1')
    nav.search = 'deal=d1'
    draw()
    const drawer = document.querySelector('[data-deal-drawer]')!
    expect(drawer.textContent).toContain('Wellness retreat booking')
    expect(drawer.textContent).toContain('Send the proposal')
    expect(drawer.querySelector('a')!.getAttribute('href')).toBe('/spaces/meld/crm/deals/d1')
    const box = drawer.querySelector('input[type="checkbox"]') as HTMLInputElement
    await act(async () => box.click())
    expect(writes.toggle).toHaveBeenCalledWith('meld', 't1', 'd1', true)
  })

  it('shows no Deals chip where the Space has no CRM', () => {
    draw(false)
    expect(chips()).not.toContain('Deals')
  })
})
