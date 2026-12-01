// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { buildBoard } from '@/lib/calendar/planner/board'
import { statusBoard } from '@/lib/calendar/project-status-board'
import type { PlannerData } from '@/lib/calendar/planner/types'
import type { SpacePlan } from '@/lib/calendar/plans'

// THE TIMELINE (SCAN-1414): every project with a start or due day as a bar across the weeks, ordered by
// start then due, labeled with its type, owner and status, flagged Overdue, kept to the kind chip, and
// opened in the one Plan drawer like the Board and the List. Projects with no days wait under No dates yet.

const nav = vi.hoisted(() => ({ search: '', push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh }),
  useSearchParams: () => new URLSearchParams(nav.search),
}))
vi.mock('../calendar/plan-actions', () => ({
  saveSpacePlan: vi.fn(async () => ({ data: { id: 'new' } })),
  savePlaybook: vi.fn(async () => ({ data: undefined })),
  startPlanFromPlaybook: vi.fn(async () => ({ data: { id: 'from-book' } })),
}))
vi.mock('../calendar/plan-drawer', () => ({
  PlanDrawer: ({ plan, open }: { plan: SpacePlan | null; open: boolean }) =>
    open && plan ? <div data-testid="drawer">{plan.title}</div> : null,
}))

import { PlansPlace } from './plans-place'

const today = '2026-12-01'
const own = { id: 's', role: 'Host' as const, status: 'accepted' as const }
const spacePlan = (id: string, title: string, targetKind: SpacePlan['targetKind'], extra: Partial<SpacePlan> = {}): SpacePlan => ({
  id, spaceId: 's', title, stage: 'plan', notes: null, links: [], files: [], targetKind, playbookId: null,
  ownerProfileId: null, createdBy: null, archivedAt: null, createdAt: '', updatedAt: '', ...extra,
})
const plans: SpacePlan[] = [
  spacePlan('launch', 'Site launch', 'feature', { startOn: '2026-12-14', dueOn: '2026-12-31', status: 'deferred' }),
  spacePlan('retreat', 'Spring retreat', 'event', { startOn: '2026-12-02', dueOn: '2027-01-10', ownerProfileId: 'ana' }),
  spacePlan('late', 'Grant report', 'general', { dueOn: '2026-10-15' }),
  spacePlan('roof', 'Fix the roof', 'maintenance'),
  spacePlan('gone', 'Called off', 'event', { dueOn: '2026-12-20', archivedAt: '2026-11-01T00:00:00Z' }),
]
const kindById = Object.fromEntries(plans.map((p) => [p.id, p.targetKind]))
const data: PlannerData = {
  plans: plans.map((p) => ({ id: p.id, title: p.title, stage: 'planning' as const, target: 'Event', team: [], spaces: [own] })),
  items: [],
  tasks: [],
}

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  nav.search = 'view=timeline'
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function draw() {
  act(() =>
    root.render(
      <PlansPlace
        slug="meld"
        columns={statusBoard(buildBoard(data, today, 's'), [], today)}
        kindById={kindById}
        plans={plans}
        pencilByPlan={{}}
        playbooks={[]}
        team={[{ id: 'ana', name: 'Ana Ruiz', avatarUrl: null }]}
        todayKey={today}
      />,
    ),
  )
}
const rowNames = () =>
  Array.from(host.querySelectorAll('ul[aria-label="Projects on the timeline"] button')).map((b) => b.getAttribute('aria-label'))

describe('the Timeline view', () => {
  it('is one of the Projects views', () => {
    draw()
    const views = Array.from(host.querySelectorAll('[role="radiogroup"] [role="radio"], [aria-label="Projects views"] button')).map((b) => b.textContent)
    expect(views).toContain('Timeline')
  })

  it('draws each dated project in start-then-due order, with overdue work first and its flag said', () => {
    draw()
    expect(rowNames()).toEqual([
      'Grant report, due Thu, Oct 15, Overdue',
      'Spring retreat, due Sun, Jan 10, Active',
      'Site launch, due Thu, Dec 31, Deferred',
    ])
    const late = host.querySelector('ul[aria-label="Projects on the timeline"] button[data-overdue]')!
    expect(late.textContent).toContain('Overdue')
    expect(late.textContent).toContain('earlier')
    expect(host.querySelectorAll('[data-timeline-bar]').length).toBe(3)
  })

  it('labels a row with its type and owner, and leaves a called-off project off', () => {
    draw()
    const retreat = Array.from(host.querySelectorAll('button')).find((b) => b.getAttribute('aria-label')?.startsWith('Spring retreat'))!
    expect(retreat.textContent).toContain('Event · Ana Ruiz')
    expect(host.textContent).not.toContain('Called off')
  })

  it('lists projects with no days under No dates yet', () => {
    draw()
    const undated = host.querySelector('section[aria-label="No dates yet"]')!
    expect(undated.textContent).toContain('Fix the roof')
    expect(undated.textContent).toContain('Upkeep')
  })

  it('keeps only the kind the chip names', () => {
    nav.search = 'view=timeline&kind=features'
    draw()
    expect(rowNames()).toEqual(['Site launch, due Thu, Dec 31, Deferred'])
    expect(host.querySelector('section[aria-label="No dates yet"]')).toBeNull()
  })

  it('scrolls sideways inside its own box only', () => {
    draw()
    const box = host.querySelector('[aria-label="Projects by week"]')!
    expect(box.className).toContain('overflow-x-auto')
    expect(box.className).toContain('max-w-full')
  })

  it('opens a row in the one Plan drawer by ?plan=, the way the Board does', () => {
    const pushState = vi.spyOn(window.history, 'pushState')
    draw()
    const row = Array.from(host.querySelectorAll('button')).find((b) => b.getAttribute('aria-label')?.startsWith('Site launch'))!
    act(() => row.click())
    expect(pushState).toHaveBeenCalledWith({ fqPlan: 'launch' }, '', '/spaces/meld/settings/plans?view=timeline&plan=launch')
  })
})
