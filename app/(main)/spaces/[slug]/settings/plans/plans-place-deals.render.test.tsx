// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { buildBoard } from '@/lib/calendar/planner/board'
import { statusBoard } from '@/lib/calendar/project-status-board'
import type { PlannerData } from '@/lib/calendar/planner/types'
import type { ProjectDeal } from '@/lib/crm/project-deals'

// DEALS ARE PROJECTS (owner 2026-12-01: "roll everything into Projects. Deals are just a thing you can do
// with Projects"; ADR-2001). Deals is a kind of project, not a separate board: a deal with a project shows
// once, as that project; a deal without one waits in Not started on the Deals board, and opening it starts
// its project and opens it.

const nav = vi.hoisted(() => ({ search: '', push: vi.fn(), refresh: vi.fn() }))
const writes = vi.hoisted(() => ({
  toggle: vi.fn(async () => ({ data: undefined })),
  update: vi.fn(async () => ({ data: undefined })),
  move: vi.fn(async () => ({ data: undefined })),
  start: vi.fn(async () => ({ data: { planId: 'p-d1', title: 'Wellness retreat booking', href: '', created: true, framework: null, todosAdded: 0 } })),
}))
vi.mock('@/lib/work-views/saved-view-actions', () => ({
  listWorkViews: async () => [],
  saveWorkView: async () => ({ data: { id: 'v' } }),
  shareWorkView: async () => ({ data: undefined }),
  removeWorkView: async () => ({ data: undefined }),
}))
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
vi.mock('../../crm/deal-actions', () => ({ updateSpaceDeal: writes.update, toggleSpaceDealTask: writes.toggle, openSpaceClientPlan: writes.start }))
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
const deals = { list: [deal], stages, readOnly: false, dealByPlan: {} as Record<string, string> }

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

function draw(withDeals: typeof deals | null = deals) {
  act(() =>
    root.render(
      <PlansPlace
        slug="meld"
        columns={statusBoard(buildBoard(data, '2026-11-29', 's'), [], '2026-11-29')}
        kindById={{ retreat: 'event' }}
        plans={[]}
        pencilByPlan={{}}
        team={[{ id: 'ana', name: 'Ana Ruiz', avatarUrl: null }]}
        deals={withDeals}
      />,
    ),
  )
}
const chips = () => Array.from(host.querySelectorAll('[aria-label="Type of project"] button')).map((b) => b.textContent)

describe('deals on the Projects page', () => {
  it('has no Deals tab of its own: Deals is one of the project kinds', () => {
    draw()
    expect(chips()).toEqual(['Projects', 'To Do', 'Events', 'Deals'])
    draw(null)
    expect(chips()).toEqual(['Projects', 'To Do', 'Events', 'Deals'])
  })

  // Owner 2026-12-01, "One board for everything": no second Deals board; a deal with no project leads the
  // one project board as Not started.
  // Owner 2026-12-15 card, "Deals in their own saved view": the plain Projects view is the team's own work.
  it('keeps deals out of the plain Projects view, on the List and on the Board', () => {
    draw()
    expect(host.textContent).not.toContain('Wellness retreat booking')
    nav.search = 'view=board'
    draw()
    expect(host.querySelector('section[aria-label^="Not started"]')).toBeNull()
  })

  it('shows a deal with no project as Not started on the one project board under Deals', () => {
    nav.search = 'view=board&kind=clients'
    draw()
    expect(host.querySelector('[aria-label="Deals by stage"]')).toBeNull()
    const board = host.querySelector('[aria-label="Projects by status"]')!
    const loose = board.querySelector('section[aria-label^="Not started"]')!
    expect(loose.textContent).toContain('Wellness retreat booking')
    expect(loose.textContent).toContain('Talking')
    expect(loose.textContent).toContain('0 of 1 to-dos done')
  })

  it('keeps only the deals under the Deals chip, and an older ?kind=deals link lands there', () => {
    nav.search = 'kind=deals'
    draw()
    expect(host.textContent).toContain('Wellness retreat booking')
    expect(host.textContent).not.toContain('Spring retreat')
  })

  it('starts the project when a deal with no project is opened, and opens it', async () => {
    nav.search = 'kind=clients'
    draw()
    const card = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Wellness retreat booking'))!
    await act(async () => card.click())
    expect(writes.start).toHaveBeenCalledWith('meld', 'd1')
    expect(nav.push).toHaveBeenCalledWith('/spaces/meld/settings/plans?kind=clients&plan=p-d1', { scroll: false })
  })

  it('shows a deal that has a project once, as that project, and opens the project for a deal link', () => {
    nav.search = 'deal=d1'
    draw({ ...deals, dealByPlan: { retreat: 'd1' } })
    expect(host.querySelector('section[aria-label^="Not started"]')).toBeNull()
    expect(document.querySelector('[data-deal-drawer]')).toBeNull()
  })

  it('opens a read-only deal in its own drawer, where the to-dos still show', () => {
    nav.search = 'deal=d1'
    draw({ ...deals, readOnly: true })
    const drawer = document.querySelector('[data-deal-drawer]')!
    expect(drawer.textContent).toContain('Send the proposal')
    expect(drawer.textContent).not.toContain('Open as a project')
  })

  it('Messages lists the Deals down the left with each contact, and no type chips', () => {
    nav.search = 'view=messages'
    act(() =>
      root.render(
        <PlansPlace
          slug="meld"
          columns={statusBoard(buildBoard(data, '2026-11-29', 's'), [], '2026-11-29')}
          kindById={{ retreat: 'client' }}
          plans={[]}
          pencilByPlan={{}}
          team={[{ id: 'ana', name: 'Ana Ruiz', avatarUrl: null }]}
          deals={{ ...deals, dealByPlan: { retreat: 'd1' } }}
        />,
      ),
    )
    const list = host.querySelector('[aria-label="Deals to message"]')!
    expect(list.textContent).toContain('Spring retreat')
    expect(list.textContent).toContain('Sam Lee')
    expect(host.querySelector('[aria-label="Type of project"]')).toBeNull()
    expect(host.textContent).toContain('Pick someone on the left')
  })

  it('Messages opens the picked Deal in place', () => {
    nav.search = 'view=messages'
    draw()
    const row = host.querySelector('[data-message-row]') as HTMLButtonElement
    expect(row.textContent).toContain('Wellness retreat booking')
  })
})
