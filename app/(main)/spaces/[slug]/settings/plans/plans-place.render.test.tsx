// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { buildBoard } from '@/lib/calendar/planner/board'
import { statusBoard } from '@/lib/calendar/project-status-board'
import type { PlannerData } from '@/lib/calendar/planner/types'
import type { SpacePlan } from '@/lib/calendar/plans'

// SCAN-1403: the Plans page draws the one board model as a Board and a List, keeps the kind the chip
// names, folds a Pencil whose dates all passed, and opens every Plan in the one Plan drawer by `?plan=`.

const nav = vi.hoisted(() => ({ search: '', push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }))
vi.mock('@/lib/work-views/saved-view-actions', () => ({
  listWorkViews: async () => [],
  saveWorkView: async () => ({ data: { id: 'v' } }),
  shareWorkView: async () => ({ data: undefined }),
  removeWorkView: async () => ({ data: undefined }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.search),
}))
vi.mock('../calendar/plan-actions', () => ({
  saveSpacePlan: vi.fn(async () => ({ data: { id: 'new' } })),
  savePlaybook: vi.fn(async () => ({ data: undefined })),
  startPlanFromPlaybook: vi.fn(async () => ({ data: { id: 'from-book' } })),
  moveProjectStage: vi.fn(async () => ({ data: undefined })),
  archiveSpacePlan: vi.fn(async () => ({ data: undefined })),
  deleteSpacePlan: vi.fn(async () => ({ data: undefined })),
}))
vi.mock('../calendar/project-deal-actions', () => ({
  setProjectOwner: vi.fn(async () => ({ data: undefined })),
  setProjectStatus: vi.fn(async () => ({ data: undefined })),
  setProjectSchedule: vi.fn(async () => ({ data: undefined })),
}))
vi.mock('../calendar/plan-drawer', () => ({
  PlanDrawer: ({ plan, open }: { plan: SpacePlan | null; open: boolean }) =>
    open && plan ? <div data-testid="drawer">{plan.title}</div> : null,
}))

import type { ComponentProps } from 'react'
import { PlansPlace, StartPlanButton } from './plans-place'

const today = '2026-11-29'
const own = { id: 's', role: 'Host' as const, status: 'accepted' as const }
const data: PlannerData = {
  plans: [
    { id: 'retreat', title: 'Spring retreat', stage: 'planning', target: 'Event', team: ['ana'], spaces: [own] },
    { id: 'old', title: 'Autumn maybe', stage: 'pencil', target: 'Event', team: [], spaces: [own] },
    { id: 'roof', title: 'Fix the roof', stage: 'pencil', target: 'Maintenance', team: [], spaces: [own] },
  ],
  items: [
    { id: 'a', title: 'a', kind: 'planning', date: '2026-12-12', startMin: null, durMin: 60, plan: 'retreat' },
    { id: 'b', title: 'b', kind: 'pencil', date: '2026-10-01', startMin: null, durMin: 60, plan: 'old' },
    { id: 'c', title: 'c', kind: 'pencil', date: '2026-12-20', startMin: null, durMin: 60, plan: 'roof' },
  ],
  tasks: [
    { id: 't1', title: 'Book the hall', due: null, done: true, plan: 'retreat' },
    { id: 't2', title: 'Send invites', due: null, done: false, plan: 'retreat' },
  ],
}
const spacePlan = (id: string, title: string, targetKind: SpacePlan['targetKind']): SpacePlan => ({
  id, spaceId: 's', title, stage: 'plan', notes: null, links: [], files: [], targetKind, playbookId: null,
  ownerProfileId: null, createdBy: null, archivedAt: null, createdAt: '', updatedAt: '',
})
const plans = [spacePlan('retreat', 'Spring retreat', 'event'), spacePlan('old', 'Autumn maybe', 'event'), spacePlan('roof', 'Fix the roof', 'maintenance')]
const kindById = { retreat: 'event', old: 'event', roof: 'maintenance' }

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
})

function draw(extra: Partial<ComponentProps<typeof PlansPlace>> = {}) {
  act(() =>
    root.render(
      <PlansPlace
        slug="meld"
        columns={statusBoard(buildBoard(data, today, 's'), [], today)}
        kindById={kindById}
        plans={plans}
        pencilByPlan={{}}
        team={[{ id: 'ana', name: 'Ana Ruiz', avatarUrl: null }]}
        {...extra}
      />,
    ),
  )
}

describe('the Plans page', () => {
  it('draws the Board by status (Active, Deferred, Done) and folds a Pencil whose dates all passed', () => {
    nav.search = 'view=board'
    draw()
    const board = host.querySelector('[aria-label="Projects by status"]')!
    expect(Array.from(board.querySelectorAll('section h2')).map((h) => h.textContent)).toEqual(['Active', 'Deferred', 'Done'])
    const active = board.querySelector('section[aria-label^="Active"]')!
    expect(active.querySelector('details')!.textContent).toContain('1 Pencil whose dates passed')
    expect(active.querySelector('details')!.textContent).toContain('Autumn maybe')
    expect(host.textContent).toContain('1 of 2 to-dos')
  })

  it('keeps only the kind the chip names', () => {
    nav.search = 'kind=other'
    draw()
    expect(host.textContent).toContain('Fix the roof')
    expect(host.textContent).not.toContain('Spring retreat')
  })

  // Owner 2026-12-01, the simplify audit: the List opens first.
  it('opens on the List: compact rows with type, status, next date and to-dos done', () => {
    draw()
    const list = host.querySelector('[data-project-category="events"] ul')!
    expect(list.textContent).toContain('Spring retreat')
    expect(list.textContent).toContain('Active')
    expect(list.textContent).toContain('1/2')
  })

  // Owner 2026-12-01, the simplify audit: Templates live inside Start a project, not on a tab.
  it('keeps the Templates inside Start a project, with Start from template and Save as template', () => {
    draw()
    expect(Array.from(host.querySelectorAll('[aria-label="Projects views"] button')).map((b) => b.textContent)).toEqual(['List', 'Board', 'Cards', 'Timeline', 'Messages'])
    act(() =>
      root.render(
        <StartPlanButton slug="meld" playbooks={[{ id: 'pb', spaceId: 's', title: 'Open house', eventType: 'workshop', taskTitles: ['Chairs', 'Tea'], notes: null }]}>
          Start a project
        </StartPlanButton>,
      ),
    )
    act(() => host.querySelector('button')!.click())
    const templates = document.querySelector('[data-start-templates]')!
    expect(templates.textContent).toContain('Or start from a template (1)')
    expect(templates.textContent).toContain('Open house')
    expect(templates.textContent).toContain('Start from template')
    expect(templates.textContent).toContain('Save as template')
  })

  // Owner 2026-12-01 card: "Owner required, date nudged".
  it('asks Start a project for an owner, you by default, and a due day', () => {
    act(() =>
      root.render(
        <StartPlanButton slug="meld" viewerId="me" team={[{ id: 'me', name: 'Me Myself', avatarUrl: null }, { id: 'ana', name: 'Ana Ruiz', avatarUrl: null }]}>
          Start a project
        </StartPlanButton>,
      ),
    )
    act(() => host.querySelector('button')!.click())
    const owner = document.querySelector('select[id$="-owner"]') as HTMLSelectElement
    expect([...owner.options].map((o) => o.textContent)).toEqual(['You', 'Ana Ruiz'])
    expect(owner.value).toBe('')
    expect(document.querySelector('input[type="date"][id$="-due"]')).not.toBeNull()
  })

  it('leads each category table with its live projects that have no date', () => {
    const bare: PlannerData = {
      plans: [...data.plans, { id: 'grant', title: 'Grant report', stage: 'planning', target: 'General', team: [], spaces: [own] }],
      items: data.items,
      tasks: data.tasks,
    }
    act(() =>
      root.render(
        <PlansPlace
          slug="meld"
          columns={statusBoard(buildBoard(bare, today, 's'), [], today)}
          kindById={{ ...kindById, grant: 'general' }}
          plans={[...plans, spacePlan('grant', 'Grant report', 'general')]}
          pencilByPlan={{}}
          team={[{ id: 'ana', name: 'Ana Ruiz', avatarUrl: null }]}
        />,
      ),
    )
    const todo = host.querySelector('[data-project-category="todo"]')!
    const rows = Array.from(todo.querySelectorAll('ul > li')).map((li) => li.textContent ?? '')
    expect(rows[0]).toContain('Grant report')
    expect(todo.querySelector('li[data-needs-a-date]')?.textContent).toContain('Grant report')
    const events = host.querySelector('[data-project-category="events"]')!
    expect(events.textContent).toContain('Spring retreat')
    expect(events.textContent).not.toContain('Grant report')
  })

  // Owner 2026-12-02: "I want each category to show here": the List groups To Do, Events, Deals, in that order.
  it('groups the List under To Do, Events and Deals, and a chip shows only its own group', () => {
    draw()
    const groups = Array.from(host.querySelectorAll('[data-project-category]'))
    // Owner 2026-12-02: "The highlighted Project title should be the title of each category type."
    expect(groups.map((g) => g.querySelector('[data-list-heading]')?.textContent)).toEqual(['To Do', 'Events'])
    expect(groups[0].textContent).toContain('Fix the roof')
    nav.search = 'kind=events'
    draw()
    expect(Array.from(host.querySelectorAll('[data-project-category]')).map((g) => g.getAttribute('data-project-category'))).toEqual(['events'])
  })

  it('opens a project on its own page, and an older ?plan= link still opens the panel', () => {
    const pushState = vi.spyOn(window.history, 'pushState')
    nav.search = 'view=board'
    draw()
    const card = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Spring retreat'))!
    act(() => card.click())
    // A tap shows the card's quick panel; only Edit opens the project (owner 2026-12-01).
    expect(pushState).not.toHaveBeenCalled()
    const edit = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Edit')!
    act(() => edit.click())
    // A project has its own page (owner 2026-12-15, LIVE-3962); the panel is no longer how it opens.
    expect(nav.push).toHaveBeenCalledWith('/spaces/meld/settings/plans/retreat')
    expect(pushState).not.toHaveBeenCalled()
    nav.search = 'plan=retreat'
    draw()
    expect(host.querySelector('[data-testid="drawer"]')!.textContent).toBe('Spring retreat')
  })

  // A LONG PRESS STANDS IN FOR A DRAG ON A PHONE (build brief step 8).
  it('holding a card with a finger opens its move panel, and the tap that ends the hold does not close it', () => {
    vi.useFakeTimers()
    try {
      nav.search = 'view=board'
      draw()
      const card = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Spring retreat'))!
      const li = card.closest('[data-plan-card-hold]')!
      const down = (type: string) => {
        const e = new Event('pointerdown', { bubbles: true })
        Object.defineProperty(e, 'pointerType', { value: type })
        act(() => {
          li.dispatchEvent(e)
        })
      }
      // A mouse press is not a hold.
      down('mouse')
      act(() => {
        vi.advanceTimersByTime(600)
      })
      expect(host.querySelector('[data-plan-card-quick]')).toBeNull()
      // A short touch is a tap, not a hold.
      down('touch')
      act(() => {
        vi.advanceTimersByTime(200)
        li.dispatchEvent(new Event('pointerup', { bubbles: true }))
        vi.advanceTimersByTime(600)
      })
      expect(host.querySelector('[data-plan-card-quick]')).toBeNull()
      down('touch')
      act(() => {
        vi.advanceTimersByTime(500)
      })
      expect(host.querySelector('[data-plan-card-quick]')).not.toBeNull()
      act(() => card.click())
      expect(host.querySelector('[data-plan-card-quick]')).not.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a card tap shows Status, Owner, Edit and Delete in place, and Status saves', async () => {
    const actions = await import('../calendar/project-deal-actions')
    nav.search = 'view=board'
    draw()
    const card = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Spring retreat'))!
    act(() => card.click())
    expect(card.getAttribute('aria-expanded')).toBe('true')
    const panel = host.querySelector('[data-plan-card-quick]')!
    expect(panel.textContent).toContain('Status')
    expect(panel.textContent).toContain('Owner')
    expect(panel.textContent).toContain('Delete')
    expect(panel.textContent).not.toContain('Archive')
    const select = panel.querySelector('select')!
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['Active', 'Deferred', 'Done'])
    await act(async () => {
      select.value = 'deferred'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(actions.setProjectStatus).toHaveBeenCalledWith('meld', 'retreat', 'deferred')
    expect(nav.refresh).toHaveBeenCalled()
  })

  it('Delete on the card asks once, then deletes the project for good', async () => {
    const actions = await import('../calendar/plan-actions')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    // The card and its quick panel live on the Board; the List opens first (SCAN-1438).
    nav.search = 'view=board'
    draw()
    const card = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.includes('Spring retreat'))!
    act(() => card.click())
    const panel = host.querySelector('[data-plan-card-quick]')!
    const del = Array.from(panel.querySelectorAll('button')).find((b) => b.textContent === 'Delete')!
    await act(async () => del.click())
    // No deal on this project, so there is no second question.
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(confirm.mock.calls[0][0]).toContain('cannot be undone')
    expect(actions.deleteSpacePlan).toHaveBeenCalledWith('meld', 'retreat', false)
    confirm.mockRestore()
  })

  it('closing never hands Next its own history state back, so the drawer really closes', () => {
    // Next marks its own entries `__NA`; a replaceState carrying that mark updates the address bar but
    // not useSearchParams, which left the drawer open after Close or Archive (owner 2026-12-01).
    window.history.replaceState({ __NA: true }, '', window.location.href)
    const replaceState = vi.spyOn(window.history, 'replaceState')
    nav.search = 'kind=all'
    draw()
    const chip = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Events')!
    act(() => chip.click())
    expect(replaceState).toHaveBeenCalled()
    for (const [state] of replaceState.mock.calls) expect((state as { __NA?: boolean } | null)?.__NA).toBeUndefined()
  })
  // THE VIEW BAR (owner 2026-12-15: "controls everywhere... minimal control sets").
  it('draws the view bar on the List: Group, whose, status and Sort, and no Reset on the plain view', () => {
    draw()
    const bar = host.querySelector('[data-view-bar]')!
    expect(Array.from(bar.querySelectorAll('select')).map((s) => s.getAttribute('aria-label'))).toEqual(['Group by', 'Whose', 'Status', 'Sort by'])
    expect(bar.textContent).not.toContain('Reset')
  })

  it('groups by status from the address: one table per status, in the bar\'s order, with a count', () => {
    nav.search = 'group=status&sort=title'
    draw()
    const groups = Array.from(host.querySelectorAll('[data-work-group]'))
    expect(groups.map((g) => g.getAttribute('data-work-group'))).toEqual(['active'])
    expect(groups[0].querySelector('[data-list-heading]')?.textContent).toBe('Active3')
    const titles = Array.from(groups[0].querySelectorAll('[data-row-edit] button')).map((b) => b.getAttribute('aria-label'))
    // The Pencil whose dates all passed still folds away under the table, after the live rows.
    expect(titles).toEqual(['Open Fix the roof', 'Open Spring retreat', 'Open Autumn maybe'])
    expect(host.querySelector('[data-view-bar]')!.textContent).toContain('Reset')
  })

  it('by owner puts the ownerless last, and the whose filter keeps one person', () => {
    nav.search = 'group=owner'
    draw()
    expect(Array.from(host.querySelectorAll('[data-work-group] [data-list-heading]')).map((h) => h.textContent)).toEqual(['Ana Ruiz1', 'No owner yet2'])
    nav.search = 'owner=ana'
    draw()
    expect(host.textContent).toContain('Spring retreat')
    expect(host.textContent).not.toContain('Fix the roof')
  })

  it('changing a control writes the view into the address, and a row changes status in place', async () => {
    const replaceState = vi.spyOn(window.history, 'replaceState')
    draw()
    const group = host.querySelector<HTMLSelectElement>('select[aria-label="Group by"]')!
    act(() => {
      group.value = 'owner'
      group.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(String(replaceState.mock.calls.at(-1)?.[2])).toContain('group=owner')
    const { setProjectStatus } = await import('../calendar/project-deal-actions')
    const status = host.querySelector<HTMLSelectElement>('select[aria-label="Status of Spring retreat"]')!
    await act(async () => {
      status.value = 'done'
      status.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(setProjectStatus).toHaveBeenCalledWith('meld', 'retreat', 'done')
    replaceState.mockRestore()
  })
  // BOARD BY ANY GROUP, AND CARDS (owner 2026-12-15: "card views, Kanban views").
  it('the Board groups by owner with a column per teammate, and a card dropped on a person is handed to them', async () => {
    nav.search = 'view=board&group=owner'
    draw()
    const cols = Array.from(host.querySelectorAll('[data-board-column]'))
    expect(cols.map((c) => c.getAttribute('data-board-column'))).toEqual(['ana', 'nobody'])
    expect(cols[0].textContent).toContain('Spring retreat')
    const { setProjectOwner } = await import('../calendar/project-deal-actions')
    const drop = new Event('drop', { bubbles: true }) as Event & { dataTransfer: unknown }
    drop.dataTransfer = { getData: () => 'roof' }
    await act(async () => {
      cols[0].dispatchEvent(drop)
    })
    expect(setProjectOwner).toHaveBeenCalledWith('meld', 'roof', 'ana')
  })

  it('the plain Board is still by status, and a card dropped on Done is set Done', async () => {
    nav.search = 'view=board'
    draw()
    expect(Array.from(host.querySelectorAll('[data-board-column]')).map((c) => c.getAttribute('data-board-column'))).toEqual(['active', 'deferred', 'done'])
    expect(host.querySelector('[data-view-bar]')!.textContent).not.toContain('Reset')
    const { setProjectStatus } = await import('../calendar/project-deal-actions')
    const drop = new Event('drop', { bubbles: true }) as Event & { dataTransfer: unknown }
    drop.dataTransfer = { getData: () => 'roof' }
    await act(async () => {
      host.querySelector('[data-board-column="done"]')!.dispatchEvent(drop)
    })
    expect(setProjectStatus).toHaveBeenCalledWith('meld', 'roof', 'done')
  })

  it('Cards draws every project as a card under the bar\'s groups', () => {
    nav.search = 'view=cards'
    draw()
    const view = host.querySelector('[data-cards-view]')!
    expect(Array.from(view.querySelectorAll('[data-work-group]')).map((g) => g.getAttribute('data-work-group'))).toEqual(['todo', 'events'])
    expect(view.querySelectorAll('[data-plan-card]')).toHaveLength(3)
    nav.search = 'view=cards&group=none&sort=title'
    draw()
    expect(Array.from(host.querySelectorAll('[data-plan-card]')).map((c) => c.getAttribute('data-plan-card'))).toEqual(['old', 'roof', 'retreat'])
  })

  // THE TIMELINE (owner 2026-12-15: "timeline views").
  const dated = plans.map((p) => (p.id === 'retreat' ? { ...p, startOn: '2026-12-01', dueOn: '2026-12-10' } : p))
  const runs = { retreat: { from: '2026-12-01', to: '2026-12-10' } }

  it('the Timeline draws a bar on a project\'s own days and a dashed one where the days were read', () => {
    nav.search = 'view=timeline'
    draw({ plans: dated, runs, today })
    const view = host.querySelector('[data-timeline]')!
    expect(view.getAttribute('data-timeline-zoom')).toBe('month')
    expect(Array.from(view.querySelectorAll('[aria-label="Timeline zoom"] button')).map((b) => b.textContent)).toEqual(['1 week', '2 weeks', '6 weeks', 'Quarter'])
    const own = view.querySelector('[data-timeline-bar="retreat"]')!
    expect(own.getAttribute('aria-label')).toBe('Spring retreat, Tue, Dec 1 to Thu, Dec 10, Active')
    expect(own.hasAttribute('data-derived')).toBe(false)
    // Fix the roof has no days of its own: its next date draws, dashed.
    expect(view.querySelector('[data-timeline-bar="roof"]')!.hasAttribute('data-derived')).toBe(true)
    expect(Array.from(view.querySelectorAll('[data-work-group]')).map((g) => g.getAttribute('data-work-group'))).toEqual(['todo', 'events'])
    expect(view.querySelector('[data-timeline-today]')).not.toBeNull()
  })

  it('a bar dragged along the Timeline moves the project by whole days, and a read bar stays put', async () => {
    nav.search = 'view=timeline'
    draw({ plans: dated, runs, today })
    const { setProjectSchedule } = await import('../calendar/project-deal-actions')
    // Six weeks across 420 pixels: ten pixels a day.
    for (const t of Array.from(host.querySelectorAll<HTMLElement>('[data-timeline-track]'))) t.getBoundingClientRect = () => ({ width: 420 }) as DOMRect
    const pointer = (el: Element, type: string, clientX: number) => {
      const ev = new MouseEvent(type, { bubbles: true, clientX, button: 0 })
      act(() => void el.dispatchEvent(ev))
    }
    const bar = host.querySelector('[data-timeline-bar="retreat"]')!
    pointer(bar, 'pointerdown', 100)
    pointer(bar, 'pointermove', 131)
    expect(bar.textContent).toBe('+3 days')
    await act(async () => void bar.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 131 })))
    expect(setProjectSchedule).toHaveBeenCalledWith('meld', 'retreat', { startOn: '2026-12-04', dueOn: '2026-12-13', status: 'active' })
    const read = host.querySelector('[data-timeline-bar="roof"]')!
    pointer(read, 'pointerdown', 100)
    pointer(read, 'pointermove', 160)
    pointer(read, 'pointerup', 160)
    expect(setProjectSchedule).toHaveBeenCalledTimes(1)
  })

  it('the Timeline steps Earlier and Later, and zooms', () => {
    nav.search = 'view=timeline'
    draw({ plans: dated, runs, today })
    const range = () => host.querySelector('[data-timeline-range]')!.textContent
    const first = range()
    const click = (name: string) => act(() => Array.from(host.querySelectorAll<HTMLButtonElement>('[data-timeline] button')).find((b) => b.textContent === name)!.click())
    click('Later')
    expect(range()).not.toBe(first)
    click('Today')
    expect(range()).toBe(first)
    click('Quarter')
    expect(host.querySelector('[data-timeline]')!.getAttribute('data-timeline-zoom')).toBe('quarter')
  })

  // LIVE-4045: the deals stay on the server until a step needs them.
  it('asks the server for the deals on the first step to the Deals chip, and steps in place otherwise', () => {
    nav.search = ''
    nav.replace.mockClear()
    draw({ dealsHeld: true, heldDeals: 3 })
    const chip = (name: string) => Array.from(host.querySelectorAll<HTMLButtonElement>('[aria-label="Type of project"] button')).find((b) => b.textContent === name)!
    act(() => chip('Events').click())
    expect(nav.replace).not.toHaveBeenCalled()
    act(() => chip('Deals').click())
    expect(nav.replace).toHaveBeenCalledTimes(1)
    expect(String(nav.replace.mock.calls[0][0])).toContain('kind=clients')
  })

  it('steps to the Deals chip in place once the deals are here', () => {
    nav.search = ''
    nav.replace.mockClear()
    draw({})
    act(() => Array.from(host.querySelectorAll<HTMLButtonElement>('[aria-label="Type of project"] button')).find((b) => b.textContent === 'Deals')!.click())
    expect(nav.replace).not.toHaveBeenCalled()
  })

  it('asks again when the address already needs deals that were held back', () => {
    nav.search = 'kind=clients'
    nav.refresh.mockClear()
    draw({ dealsHeld: true, heldDeals: 3 })
    expect(nav.refresh).toHaveBeenCalled()
    expect(host.querySelector('[data-deals-loading]')).not.toBeNull()
  })
})
