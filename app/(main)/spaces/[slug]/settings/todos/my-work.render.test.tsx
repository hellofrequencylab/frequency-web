// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MyWorkItem } from '@/lib/work-views/my-work'

const params = vi.hoisted(() => ({ value: 'view=mywork' }))
const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }))
const actions = vi.hoisted(() => ({ quickAddTodo: vi.fn(), setTodoStatus: vi.fn(async () => ({ data: undefined })), setTodoLabels: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => nav, useSearchParams: () => new URLSearchParams(params.value) }))
vi.mock('./actions', () => actions)
vi.mock('@/components/work-views/saved-views', () => ({
  SavedViews: ({ onOpen }: { onOpen: (q: Record<string, string>) => void }) => (
    <button type="button" data-testid="open-mywork" onClick={() => onOpen({ view: 'mywork' })}>
      My work
    </button>
  ),
}))
vi.mock('../calendar/plan-todo-details', () => ({ PlanTodoDetails: () => <div data-testid="details" /> }))

import { TodosPlace } from './todos-place'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mine = (over: Partial<MyWorkItem> & { id: string; title: string }): MyWorkItem => ({ status: 'open', dueDay: null, assigneeId: 'me', planId: null, planTitle: null, priority: null, spaceId: 's1', spaceSlug: 'meld', spaceName: 'Meld', ...over })
const MINE = [
  mine({ id: 'a', title: 'Call venue', dueDay: '2026-12-01', planId: 'p1', planTitle: 'Spring retreat' }),
  mine({ id: 'b', title: 'Write the welcome', spaceId: 's2', spaceSlug: 'hq', spaceName: 'Frequency', dueDay: '2026-12-16' }),
]

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  nav.push.mockClear()
  actions.setTodoStatus.mockClear()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const draw = (myWork: readonly MyWorkItem[] | null, collaborator = false) =>
  act(() => root.render(<TodosPlace slug="meld" todos={[]} team={[]} viewerId="me" today="2026-12-15" projects={[{ id: 'p1', title: 'Spring retreat' }]} collaborator={collaborator} myWork={myWork} spaceId="s1" />))

describe('My work across Spaces on To-dos', () => {
  it('lists my to-dos under each Space, this Space first, and ticks one through its own Space', async () => {
    params.value = 'view=mywork'
    draw(MINE)
    const sections = [...host.querySelectorAll('[data-my-work-section]')]
    expect(sections.map((s) => s.querySelector('h2')!.textContent)).toEqual(['Meld1', 'Frequency1'])
    expect(sections[0].textContent).toContain('Overdue')
    expect(sections[0].querySelector('a.plan-todo-open')!.getAttribute('href')).toBe('/spaces/meld/settings/plans/p1?todo=a&from=todos')
    await act(async () => (host.querySelector('input[aria-label="Done: Write the welcome"]') as HTMLInputElement).click())
    expect(actions.setTodoStatus).toHaveBeenCalledWith('hq', 'b', 'done')
  })

  it('groups by due week when the address says so, naming each to-do\'s Space', () => {
    params.value = 'view=mywork&group=week'
    draw(MINE)
    expect([...host.querySelectorAll('[data-my-work-section] h2')].map((h) => h.textContent)).toEqual(['Overdue1', 'This week1'])
    expect(host.querySelector('[data-my-work-section="this"]')!.textContent).toContain('Frequency')
    expect(host.querySelector('[data-my-work-group="week"]')!.getAttribute('aria-pressed')).toBe('true')
  })

  it('opens with a real visit, because the server reads it', async () => {
    params.value = ''
    draw(null)
    expect(host.querySelector('[data-my-work]')).toBeNull()
    await act(async () => (host.querySelector('[data-testid="open-mywork"]') as HTMLButtonElement).click())
    expect(nav.push).toHaveBeenCalledWith('/spaces/meld/settings/todos?view=mywork')
  })

  it('gives a Collaborator a link to it, since they have no saved views row', () => {
    params.value = ''
    draw(null, true)
    expect(host.querySelector('[data-my-work-link]')!.getAttribute('href')).toBe('/spaces/meld/settings/todos?view=mywork')
  })
})
