// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpacePlan } from '@/lib/calendar/plans'
import type { CrmTask } from '@/lib/crm/tasks-core'

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
const todoActions = vi.hoisted(() => ({
  quickAddTodo: vi.fn(async () => ({ data: { id: 'new' } })),
  setTodoStatus: vi.fn(async () => ({ data: undefined })),
  setTodoLabels: vi.fn(async (_slug: string, _id: string, labels: string[]) => ({ data: { labels } })),
}))
const projectActions = vi.hoisted(() => ({
  setProjectStatus: vi.fn(async () => ({ data: undefined })),
  setProjectLabels: vi.fn(async (_slug: string, _id: string, labels: string[]) => ({ data: { labels } })),
}))
vi.mock('next/navigation', () => ({ useRouter: () => nav }))
vi.mock('../../todos/actions', () => todoActions)
vi.mock('../../calendar/project-deal-actions', () => projectActions)
vi.mock('../../calendar/plan-drawer', () => ({
  PlanDrawer: ({ open, settingsOnly }: { open: boolean; settingsOnly?: boolean }) => (open ? <div data-testid="settings" data-settings-only={String(Boolean(settingsOnly))} /> : null),
}))
vi.mock('../../calendar/plan-comment-thread', () => ({ PlanCommentThread: () => <div data-testid="thread" /> }))
vi.mock('../../calendar/plan-todo-details', () => ({ PlanTodoDetails: () => <div data-testid="details" /> }))

import { ProjectPage } from './project-page'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const plan = { id: 'p1', spaceId: 's1', title: 'Spring retreat', targetKind: 'event', status: 'active', ownerProfileId: 'u1', dueOn: '2026-12-01' } as unknown as SpacePlan
const todo = (over: Partial<CrmTask> & { id: string; title: string }): CrmTask => ({ status: 'open', dueAt: null, assigneeProfileId: 'u1', notes: null, priority: null, planId: 'p1', ...over }) as unknown as CrmTask
const TODOS = [
  todo({ id: 'a', title: 'Venue: call them', dueAt: '2026-12-10T12:00:00.000Z' }),
  todo({ id: 'b', title: 'Venue: sign the contract', status: 'doing' }),
  todo({ id: 'c', title: 'Send invites' }),
  todo({ id: 'd', title: 'Pick a date', status: 'done' }),
]

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  for (const m of [nav.push, nav.refresh, todoActions.quickAddTodo, todoActions.setTodoStatus]) m.mockClear()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const draw = () => act(() => root.render(<ProjectPage slug="meld" plan={plan} todos={TODOS} comments={[]} team={[{ id: 'u1', name: 'Emily Ross', handle: 'emily' }]} today="2026-12-15" />))

describe("a project's own page", () => {
  it('draws the to-dos as lists, the done ones folded, and says the project is overdue', () => {
    draw()
    const lists = [...host.querySelectorAll('[data-project-list]')].map((s) => [s.getAttribute('data-project-list'), s.querySelectorAll('li.plan-todo').length])
    expect(lists).toEqual([
      ['Venue', 2],
      ['', 1],
    ])
    // Inside its list a to-do drops the list's name.
    expect(host.querySelector('[data-project-list="Venue"] .plan-todo-title')!.textContent).toBe('call them')
    expect(host.querySelector('[data-project-done] summary')!.textContent).toBe('Done · 1')
    expect(host.textContent).toContain('1 of 4 done')
    expect(host.textContent).toContain('Overdue · Thu, Dec 10')
    expect((host.querySelector('select[aria-label="Project status"]') as HTMLSelectElement).selectedOptions[0].textContent).toBe('Overdue')
  })

  it('ticks a to-do, and adds one to a list from plain words', async () => {
    draw()
    const tick = host.querySelector('input[aria-label="Done: Send invites"]') as HTMLInputElement
    await act(async () => tick.click())
    expect(todoActions.setTodoStatus).toHaveBeenCalledWith('meld', 'c', 'done')

    const input = host.querySelector('input[aria-label="Add a to-do"]') as HTMLInputElement
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    act(() => {
      setValue.call(input, 'Book the bus @emily fri')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.querySelector('[data-project-add]')!.textContent).toContain('Will add Book the bus for Emily Ross, due Fri, Dec 18')
    const list = host.querySelector('select[aria-label="List"]') as HTMLSelectElement
    act(() => {
      list.value = 'Venue'
      list.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => (host.querySelector('[data-project-add]') as HTMLFormElement).requestSubmit())
    expect(todoActions.quickAddTodo).toHaveBeenCalledWith('meld', 'Venue: Book the bus @emily fri', 'p1')
  })

  it('opens the side panel for settings only', () => {
    draw()
    expect(host.querySelector('[data-testid="settings"]')).toBeNull()
    act(() => (host.querySelector('[data-project-settings]') as HTMLButtonElement).click())
    expect(host.querySelector('[data-testid="settings"]')!.getAttribute('data-settings-only')).toBe('true')
  })

  // LABELS AND THE LINK FROM TO-DOS (LIVE-3988).
  it('adds and removes a project label, saving the whole set each time', async () => {
    act(() => root.render(<ProjectPage slug="meld" plan={{ ...plan, labels: ['Launch'] } as SpacePlan} todos={TODOS} comments={[]} team={[]} today="2026-12-15" />))
    const box = host.querySelector('[data-project-labels] input[aria-label="Add a label to this project"]') as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setter.call(box, ' q1  plan ')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    expect(projectActions.setProjectLabels).toHaveBeenCalledWith('meld', 'p1', ['Launch', 'q1 plan'])
    await act(async () => (host.querySelector('[aria-label="Remove the label Launch from this project"]') as HTMLButtonElement).click())
    expect(projectActions.setProjectLabels).toHaveBeenLastCalledWith('meld', 'p1', ['q1 plan'])
  })

  it('puts a label back and says why when the server refuses', async () => {
    projectActions.setProjectLabels.mockResolvedValueOnce({ error: 'You do not have access to this Space.' } as never)
    act(() => root.render(<ProjectPage slug="meld" plan={{ ...plan, labels: ['Launch'] } as SpacePlan} todos={TODOS} comments={[]} team={[]} today="2026-12-15" />))
    await act(async () => (host.querySelector('[aria-label="Remove the label Launch from this project"]') as HTMLButtonElement).click())
    expect(host.querySelector('[data-project-labels]')!.textContent).toContain('Launch')
    expect(host.querySelector('[data-project-labels] [role="alert"]')!.textContent).toContain('You do not have access')
  })

  it('opens the to-do a link from To-dos names, with its labels to edit', () => {
    act(() => root.render(<ProjectPage slug="meld" plan={plan} todos={TODOS} comments={[]} team={[]} today="2026-12-15" openTodoId="c" />))
    expect(host.querySelectorAll('[data-testid="details"]').length).toBe(1)
    expect(host.querySelector('input[aria-label=\'Add a label to "Send invites"\']')).not.toBeNull()
  })
})
