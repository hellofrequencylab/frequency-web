// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const actions = vi.hoisted(() => ({
  quickAddTodo: vi.fn(async () => ({ data: { id: 'new' } })),
  setTodoStatus: vi.fn(async () => ({ data: undefined })),
  setTodoLabels: vi.fn(async () => ({ data: { labels: [] } })),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams('owner=anyone') }))
vi.mock('./actions', () => actions)
vi.mock('@/components/work-views/saved-views', () => ({ SavedViews: () => <div data-testid="saved-views" /> }))
vi.mock('../calendar/plan-todo-details', () => ({ PlanTodoDetails: () => <div data-testid="details" /> }))

import { TodosPlace, type TodoItem } from './todos-place'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const item = (over: Partial<TodoItem> & { id: string; title: string }): TodoItem => ({
  status: 'open',
  dueDay: null,
  assigneeId: 'me',
  planId: 'p1',
  planTitle: 'Spring retreat',
  priority: null,
  labels: [],
  updatedAt: '2026-12-15T00:00:00.000Z',
  estMinutes: null,
  notes: null,
  own: true,
  ...over,
})
const TODOS = [item({ id: 'a', title: 'Call venue', canChange: true }), item({ id: 'b', title: 'Book the caterer', assigneeId: 'u2', canChange: false })]
const TEAM = [
  { id: 'me', name: 'Sam Lee', handle: 'sam' },
  { id: 'u2', name: 'Emily Ross', handle: 'emily' },
]

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  for (const m of Object.values(actions)) m.mockClear()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const draw = (collaborator: boolean) =>
  act(() => root.render(<TodosPlace slug="meld" todos={TODOS} team={TEAM} viewerId="me" today="2026-12-15" projects={[{ id: 'p1', title: 'Spring retreat' }]} collaborator={collaborator} />))

describe('To-dos for a Collaborator', () => {
  it('ticks only their own to-do; a teammate\'s shows its status in words with nothing to press', () => {
    draw(true)
    expect(host.querySelector('input[aria-label="Done: Call venue"]')).not.toBeNull()
    expect(host.querySelector('input[aria-label="Done: Book the caterer"]')).toBeNull()
    expect(host.querySelector('select[aria-label=\'Status of "Call venue"\']')).not.toBeNull()
    expect(host.querySelector('select[aria-label=\'Status of "Book the caterer"\']')).toBeNull()
    expect(host.textContent).toContain('To do')
  })

  it('leaves out saved views and the "No project" choice, and adds to one of their projects', async () => {
    draw(true)
    expect(host.querySelector('[data-testid="saved-views"]')).toBeNull()
    const pick = host.querySelector('select[aria-label="Project for the new to-do"]') as HTMLSelectElement
    expect([...pick.options].map((o) => o.textContent)).toEqual(['Spring retreat'])
    const box = host.querySelector('input[aria-label="Add a to-do"]') as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setter.call(box, 'Print signs @emily')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    // Naming a teammate sets nothing for a Collaborator: the to-do is their own.
    expect(host.querySelector('[data-quick-add-reading]')!.textContent).toContain('Nobody here is called')
    await act(async () => (host.querySelector('[data-quick-add]') as HTMLFormElement).requestSubmit())
    expect(actions.quickAddTodo).toHaveBeenCalledWith('meld', 'Print signs @emily', 'p1')
  })

  it('keeps the line and says so when the reply never arrives', async () => {
    draw(true)
    const box = host.querySelector('input[aria-label="Add a to-do"]') as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setter.call(box, 'Print signs')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    actions.quickAddTodo.mockRejectedValueOnce(new Error('offline'))
    await act(async () => (host.querySelector('[data-quick-add]') as HTMLFormElement).requestSubmit())
    expect(host.textContent).toContain('We could not confirm that was added. Try again.')
    expect(box.value).toBe('Print signs')
  })

  it('links the to-do to the page of its project', async () => {
    draw(true)
    await act(async () => (host.querySelector('.plan-todo-open') as HTMLButtonElement).click())
    expect(host.querySelector('.plan-todo-facts a')!.getAttribute('href')).toContain('/spaces/meld/settings/plans/p1?todo=a')
  })
})

describe('To-dos for the team', () => {
  it('keeps every control', async () => {
    draw(false)
    expect(host.querySelector('[data-testid="saved-views"]')).not.toBeNull()
    expect(host.querySelector('input[aria-label="Done: Call venue"]')).not.toBeNull()
    const pick = host.querySelector('select[aria-label="Project for the new to-do"]') as HTMLSelectElement
    expect([...pick.options].map((o) => o.textContent)).toContain('No project')
    await act(async () => (host.querySelector('.plan-todo-open') as HTMLButtonElement).click())
    expect(host.querySelector('.plan-todo-facts a')).not.toBeNull()
  })
})
