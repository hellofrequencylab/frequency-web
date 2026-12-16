// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const params = vi.hoisted(() => ({ value: 'view=load' }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams(params.value) }))
vi.mock('./actions', () => ({ quickAddTodo: vi.fn(), setTodoStatus: vi.fn(), setTodoLabels: vi.fn() }))
vi.mock('@/components/work-views/saved-views', () => ({ SavedViews: () => <div data-testid="saved-views" /> }))
vi.mock('../calendar/plan-todo-details', () => ({ PlanTodoDetails: () => <div data-testid="details" /> }))

import { TodosPlace, type TodoItem } from './todos-place'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const item = (over: Partial<TodoItem> & { id: string; title: string }): TodoItem => ({ status: 'open', dueDay: null, assigneeId: 'me', planId: 'p1', planTitle: 'Spring retreat', priority: null, labels: [], estMinutes: null, notes: null, own: true, ...over })
const TODOS = [
  item({ id: 'a', title: 'Call venue', dueDay: '2026-12-16', estMinutes: 41 * 60 }),
  item({ id: 'b', title: 'Book the caterer', assigneeId: 'u2', dueDay: '2026-12-10', estMinutes: 60 }),
  item({ id: 'c', title: 'Plan next year', assigneeId: 'u2', dueDay: '2027-03-01' }),
]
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
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const draw = (collaborator = false) => act(() => root.render(<TodosPlace slug="meld" todos={TODOS} team={TEAM} viewerId="me" today="2026-12-15" projects={[{ id: 'p1', title: 'Spring retreat' }]} collaborator={collaborator} />))

describe('Team load on To-dos', () => {
  it('draws a column a person with what is due in seven days, the hours, and a flag past forty', () => {
    params.value = 'view=load'
    draw()
    const cols = [...host.querySelectorAll('[data-team-load-column]')]
    expect(cols.map((c) => c.querySelector('h2')!.textContent)).toEqual(['Sam Lee', 'Emily Ross'])
    expect(cols[0].textContent).toContain('1 due in 7 days · 41h')
    expect(cols[0].textContent).toContain('Over 40h')
    expect(cols[0].getAttribute('data-team-load-over')).toBe('true')
    expect(cols[1].textContent).toContain('1 due in 7 days · 1h')
    expect(cols[1].textContent).toContain('1 overdue')
    expect(cols[1].textContent).toContain('1 more later or with no day')
    expect(cols[1].textContent).not.toContain('Over 40h')
    // The board replaces the list and its bar.
    expect(host.querySelector('[data-todo-group]')).toBeNull()
  })

  it('is the team\'s to read: a Collaborator gets the list, never the board', () => {
    params.value = 'view=load'
    draw(true)
    expect(host.querySelector('[data-team-load]')).toBeNull()
  })

  it('stays off the plain screen', () => {
    params.value = ''
    draw()
    expect(host.querySelector('[data-team-load]')).toBeNull()
    expect(host.querySelector('[data-todo-group]')).not.toBeNull()
  })

  it('shows a full week its first eight to-dos and counts the rest', () => {
    params.value = 'view=load'
    const many = Array.from({ length: 11 }, (_, n) => item({ id: `m${n}`, title: `Task ${n}`, dueDay: '2026-12-17' }))
    act(() => root.render(<TodosPlace slug="meld" todos={many} team={TEAM} viewerId="me" today="2026-12-15" projects={[]} />))
    const col = host.querySelector('[data-team-load-column="me"]')!
    expect(col.querySelectorAll('li').length).toBe(8)
    expect(col.textContent).toContain('11 due in 7 days')
    expect(col.textContent).toContain('3 more this week')
  })
})
