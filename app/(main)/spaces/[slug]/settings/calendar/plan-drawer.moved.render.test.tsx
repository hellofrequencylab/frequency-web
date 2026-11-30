// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PlanDrawer, pencilEndsLine } from './plan-drawer'
import type { SpacePlan } from '@/lib/calendar/plans'

// SCAN-1404: what the calendar's Details pane drew beside the drawer now lives in the drawer, so a Plan is
// worked in one place. The Pencil's end date, keeping one of its candidate dates, the Spaces on the Plan,
// and adding a to-do with how far from the date it falls. Same server actions the Details pane used.

const mocks = vi.hoisted(() => ({
  addPlanTodo: vi.fn(async () => ({ data: undefined })),
  setPlanHold: vi.fn(async () => ({ data: undefined })),
  pickPencilDate: vi.fn(async () => ({ data: undefined })),
  listPlanShares: vi.fn(async () => ({ data: { options: [] as { value: string; label: string }[], shares: [] as unknown[] } })),
}))

vi.mock('./task-actions', () => ({
  assignPlanTodo: async () => ({ data: undefined }),
  listPlanAssignees: async () => ({ data: [] }),
}))
vi.mock('./entry-actions', () => ({ pickPencilDate: mocks.pickPencilDate }))
vi.mock('./plan-actions', () => ({
  addPlanTodo: mocks.addPlanTodo,
  setPlanHold: mocks.setPlanHold,
  listPlanShares: mocks.listPlanShares,
  saveSpacePlan: async () => ({ data: { id: 'plan-1' } }),
  runPlanAgain: async () => ({ data: { id: 'p2', title: 'x' } }),
  planReadiness: async () => ({ gaps: [], href: null }),
  sharePlanWithSpace: async () => ({ data: { id: 's' } }),
  revokePlanShare: async () => ({ data: undefined }),
  listPlanTodos: async () => [],
  listPlanComments: async () => ({ data: [] }),
  listPlanActivity: async () => ({ data: [] }),
  postPlanComment: async () => ({ data: { id: 'c' } }),
  removePlanComment: async () => ({ data: undefined }),
  listPlanLinkableEvents: async () => [],
  archiveSpacePlan: async () => ({ data: undefined }),
  attachEventToPlan: async () => ({ data: undefined }),
  acceptVeraChecklist: async () => ({ data: undefined }),
  reanchorPlanTodos: async () => ({ data: { moved: 0, anchorDay: null } }),
  setPlanTodoDone: async () => ({ data: undefined }),
  veraPlanProposal: async () => null,
}))

const pencil: SpacePlan = {
  id: 'plan-1',
  spaceId: 'space-1',
  title: 'Supper club',
  stage: 'pencil',
  notes: null,
  links: [],
  files: [],
  targetKind: 'event',
  playbookId: null,
  ownerProfileId: null,
  createdBy: null,
  archivedAt: null,
  holdUntil: '2099-01-10',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}
const held = [
  { entryId: 'entry-a', option: 'A', date: '2099-01-03' },
  { entryId: 'entry-b', option: 'B', date: '2099-01-05' },
]

let container: HTMLDivElement | null = null
let root: Root | null = null
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  for (const m of Object.values(mocks)) m.mockClear()
})
afterEach(() => {
  if (root) act(() => root!.unmount())
  container?.remove()
  root = null
  container = null
})

async function mount(node: React.ReactNode) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(node))
  await act(async () => {
    await Promise.resolve()
  })
}
const button = (name: string) => [...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === name)
function setInput(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  setter.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('the Pencil dates, in the drawer', () => {
  it('says when the Pencil ends and sets a new end date through setPlanHold', async () => {
    const onSaved = vi.fn()
    await mount(<PlanDrawer slug="lab" plan={pencil} open onClose={() => {}} onSaved={onSaved} heldDates={held} />)
    const line = document.querySelector('[data-plan-pencil-ends]')!.textContent!
    expect(line).toContain('The Pencil ends')
    expect(line).not.toMatch(/hold/i)
    const field = document.querySelector('#plan-pencil-ends') as HTMLInputElement
    expect(document.querySelector('label[for="plan-pencil-ends"]')!.textContent).toBe('Lapses on')
    await act(async () => setInput(field, '2099-02-01'))
    expect(mocks.setPlanHold).toHaveBeenCalledWith('lab', 'plan-1', '2099-02-01')
    expect(onSaved).toHaveBeenCalledWith('plan-1', 'pencil')
  })

  it('clears the end date with an empty field', async () => {
    await mount(<PlanDrawer slug="lab" plan={pencil} open onClose={() => {}} />)
    await act(async () => setInput(document.querySelector('#plan-pencil-ends') as HTMLInputElement, ''))
    expect(mocks.setPlanHold).toHaveBeenCalledWith('lab', 'plan-1', null)
  })

  it('lists the held dates and keeps one through pickPencilDate', async () => {
    await mount(<PlanDrawer slug="lab" plan={pencil} open onClose={() => {}} heldDates={held} />)
    const list = document.querySelector('[data-plan-held-dates]')!
    expect(list.textContent).toContain('Option A')
    expect(list.textContent).toContain('Option B')
    const keeps = button('Keep this date')
    expect(keeps).toHaveLength(2)
    await act(async () => keeps[1].click())
    expect(mocks.pickPencilDate).toHaveBeenCalledWith('lab', 'entry-b')
  })

  it('offers no writes to a Plan shared read only', async () => {
    await mount(<PlanDrawer slug="lab" plan={pencil} open onClose={() => {}} heldDates={held} readOnly sharedFrom="Ocean House" />)
    expect(document.querySelector('#plan-pencil-ends')).toBeNull()
    expect(button('Keep this date')).toHaveLength(0)
  })

  it('words a passed end date as an ended Pencil, never a hold', () => {
    expect(pencilEndsLine('2026-11-20', '2026-11-29')).toMatch(/^The Pencil ended/)
    expect(pencilEndsLine('2026-11-30', '2026-11-29')).toContain('1 day left')
  })
})

describe('the Spaces on the Plan, in the drawer', () => {
  it('shows the host, a co-host and an invited Space', async () => {
    mocks.listPlanShares.mockResolvedValueOnce({
      data: {
        options: [],
        shares: [
          { id: 'sh1', planId: 'plan-1', guestSpaceId: 'g1', guestName: "Swami's Beach", status: 'pending' },
          { id: 'sh2', planId: 'plan-1', guestSpaceId: 'g2', guestName: 'Ocean House', status: 'accepted' },
        ],
      },
    })
    await mount(<PlanDrawer slug="lab" plan={pencil} open onClose={() => {}} />)
    const spaces = document.querySelector('[data-plan-spaces]')!
    expect(spaces.textContent).toContain('Your Space')
    expect(spaces.textContent).toContain('Host')
    expect(spaces.querySelector('[data-plan-space="pending"]')!.textContent).toContain("Swami's BeachInvited")
    expect(spaces.querySelector('[data-plan-space="accepted"]')!.textContent).toContain('Ocean HouseCo-host')
  })

  it('names the host on a Plan shared with this Space', async () => {
    await mount(<PlanDrawer slug="lab" plan={pencil} open onClose={() => {}} readOnly sharedFrom="Ocean House" />)
    const spaces = document.querySelector('[data-plan-spaces]')!
    expect(spaces.textContent).toContain('Ocean HouseHost')
    expect(spaces.textContent).toContain('Your SpaceCo-host')
  })
})

describe('adding a to-do, in the drawer', () => {
  it('adds one three days before the date through addPlanTodo', async () => {
    await mount(<PlanDrawer slug="lab" plan={pencil} open onClose={() => {}} />)
    await act(async () => setInput(document.querySelector('input[aria-label="New to-do"]') as HTMLInputElement, 'Buy candles'))
    await act(async () => setInput(document.querySelector('#plan-todo-offset') as HTMLInputElement, '3'))
    await act(async () => {
      document.querySelector('input[aria-label="New to-do"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    })
    expect(mocks.addPlanTodo).toHaveBeenCalledWith('lab', 'plan-1', 'Buy candles', null, -3)
  })
})
