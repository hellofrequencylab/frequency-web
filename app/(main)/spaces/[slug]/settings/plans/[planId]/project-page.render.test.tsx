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
  setProjectOwner: vi.fn(async () => ({ data: undefined })),
  setProjectLabels: vi.fn(async (_slug: string, _id: string, labels: string[]) => ({ data: { labels } })),
  setProjectVisibility: vi.fn(async (_slug: string, _id: string, on: boolean) => ({ data: { visibility: on ? 'private' : 'team' } })),
}))
vi.mock('next/navigation', () => ({ useRouter: () => nav }))
vi.mock('../../todos/actions', () => todoActions)
vi.mock('../../calendar/project-deal-actions', () => projectActions)
vi.mock('../../calendar/plan-drawer', () => ({
  PlanDrawer: ({ open, settingsOnly, settingsExtra }: { open: boolean; settingsOnly?: boolean; settingsExtra?: React.ReactNode }) =>
    open ? (
      <div data-testid="settings" data-settings-only={String(Boolean(settingsOnly))}>
        {settingsExtra}
      </div>
    ) : null,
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

  // PRIVATE PROJECTS (LIVE-4001).
  it('offers the Private switch only to someone who may flip it, and flips it', async () => {
    draw()
    await act(async () => (host.querySelector('[data-project-settings]') as HTMLButtonElement).click())
    expect(host.querySelector('[data-project-privacy]')).toBeNull()
    act(() => root.render(<ProjectPage slug="meld" plan={plan} todos={TODOS} comments={[]} team={[]} today="2026-12-15" canSetPrivacy />))
    const sw = host.querySelector('[data-project-privacy="team"] [role="switch"]') as HTMLButtonElement
    expect(sw.getAttribute('aria-checked')).toBe('false')
    await act(async () => sw.click())
    expect(projectActions.setProjectVisibility).toHaveBeenCalledWith('meld', 'p1', true)
    expect(host.querySelector('[data-project-privacy="private"]')).not.toBeNull()
  })

  it('steps the switch back and says why when the server refuses', async () => {
    projectActions.setProjectVisibility.mockResolvedValueOnce({ error: 'Only the owner of this project or a Space Admin can change who sees it.' } as never)
    act(() => root.render(<ProjectPage slug="meld" plan={plan} todos={TODOS} comments={[]} team={[]} today="2026-12-15" canSetPrivacy />))
    await act(async () => (host.querySelector('[data-project-settings]') as HTMLButtonElement).click())
    await act(async () => (host.querySelector('[data-project-privacy] [role="switch"]') as HTMLButtonElement).click())
    expect(host.querySelector('[data-project-privacy="team"]')).not.toBeNull()
    expect(host.querySelector('[data-project-privacy] [role="alert"]')!.textContent).toContain('Only the owner')
  })

  it('marks a Private project, and tells an Admin who is not on it that they see it as an Admin', () => {
    const hidden = { ...plan, visibility: 'private' } as SpacePlan
    act(() => root.render(<ProjectPage slug="meld" plan={hidden} todos={TODOS} comments={[]} team={[]} today="2026-12-15" />))
    expect(host.querySelector('[data-project-private]')!.textContent).toContain('Only the people on this project')
    act(() => root.render(<ProjectPage slug="meld" plan={hidden} todos={TODOS} comments={[]} team={[]} today="2026-12-15" seesAsAdmin />))
    expect(host.querySelector('[data-project-private]')!.textContent).toContain('You see this as an Admin')
    draw()
    expect(host.querySelector('[data-project-private]')).toBeNull()
  })

  // LINKS READ AS LINKS, ON THE CLOSED ROW TOO (owner 2026-12-16).
  it('draws a to-do\'s links as pills under the closed row, each one a real link', () => {
    const linked = [todo({ id: 'e', title: 'Sign in', notes: 'Fill in your profile.\nYour onboarding: https://example.test/onboarding' }), ...TODOS]
    act(() => root.render(<ProjectPage slug="meld" plan={plan} todos={linked} comments={[]} team={[]} today="2026-12-15" />))
    const pills = [...host.querySelectorAll('[data-plan-todo-pills="row"] a')] as HTMLAnchorElement[]
    expect(pills.map((a) => [a.textContent, a.getAttribute('href'), a.target])).toEqual([['Your onboarding', 'https://example.test/onboarding', '_blank']])
    expect(pills[0].querySelectorAll('svg').length).toBe(2)
    expect(pills[0].className).toContain('text-primary-strong')
  })

  // THE OWNER CHANGES ON THE PAGE (owner 2026-12-16).
  it('hands the project to another teammate from the page', async () => {
    const team = [
      { id: 'u1', name: 'Daniel Tyack', handle: 'daniel' },
      { id: 'u2', name: 'Emily Rajcic', handle: 'emily' },
    ]
    act(() => root.render(<ProjectPage slug="meld" plan={plan} todos={TODOS} comments={[]} team={team} today="2026-12-15" />))
    const pick = host.querySelector('[data-project-owner] select[aria-label="Owner"]') as HTMLSelectElement
    expect([...pick.options].map((o) => o.textContent)).toEqual(['Daniel Tyack', 'Emily Rajcic'])
    await act(async () => {
      pick.value = 'u2'
      pick.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(projectActions.setProjectOwner).toHaveBeenCalledWith('meld', 'p1', 'u2')
  })

  // A CLEANER HEADER, WITH THE PROJECT IN NUMBERS (owner 2026-12-16).
  it('heads the page with the owner and their face, the people on it, and the project in numbers', () => {
    const team = [
      { id: 'u1', name: 'Daniel Tyack', handle: 'daniel', avatarUrl: 'https://example.test/d.jpg' },
      { id: 'u2', name: 'Emily Rajcic', handle: 'emily' },
    ]
    const todos = [...TODOS, todo({ id: 'f', title: 'Book the bus', assigneeProfileId: 'u2', dueAt: '2026-12-17T12:00:00.000Z' })]
    act(() => root.render(<ProjectPage slug="meld" plan={plan} todos={todos} comments={[]} team={team} today="2026-12-15" />))
    const head = host.querySelector('[data-project-header]')!
    expect(head.querySelector('[data-project-owner] img')!.getAttribute('src')).toContain('d.jpg')
    expect(head.querySelector('[data-project-owner] select[aria-label="Owner"]')).not.toBeNull()
    expect(head.querySelectorAll('[data-project-people] li').length).toBe(2)
    const tiles = [...head.querySelectorAll('[data-project-stats] > *')].map((t) => t.textContent)
    expect(tiles.length).toBe(4)
    expect(tiles[0]).toContain('Open')
    expect(tiles[0]).toContain('4')
    expect(tiles[1]).toContain('Overdue')
    expect(tiles[1]).toContain('1')
    expect(tiles[2]).toContain('Due this week')
    expect(tiles[3]).toContain('14 days late')
    expect(head.textContent).toContain('1 of 5 done')
  })

  it('shows a closed to-do only its first links and counts the rest', () => {
    const notes = ['One: https://example.test/1', 'Two: https://example.test/2', 'Three: https://example.test/3', 'Four: https://example.test/4', 'Five: https://example.test/5'].join('\n')
    act(() => root.render(<ProjectPage slug="meld" plan={plan} todos={[todo({ id: 'e', title: 'Sign in', notes })]} comments={[]} team={[]} today="2026-12-15" />))
    const below = host.querySelector('[data-plan-todo-pills="row"]')!
    expect(below.querySelectorAll('a').length).toBe(3)
    expect(below.querySelector('[data-plan-todo-pills-more]')!.textContent).toBe('+2 more')
    const inline = host.querySelector('.plan-todo-line [data-plan-todo-pills="inline"]')!
    expect(inline.querySelectorAll('a').length).toBe(2)
    expect(inline.querySelector('[data-plan-todo-pills-more]')!.textContent).toBe('+3 more')
  })

  // A COLLABORATOR ON THE PROJECT (LIVE-4010): the page is theirs to work, not to run.
  it('shows a Collaborator the work and leaves out what runs the project', async () => {
    const todos = [todo({ id: 'm', title: 'Print signs', assigneeProfileId: 'c1' }), todo({ id: 'n', title: 'Book the caterer', assigneeProfileId: 'u1' })]
    const team = [
      { id: 'u1', name: 'Emily Ross', handle: 'emily' },
      { id: 'c1', name: 'Sam Lee', handle: 'sam' },
    ]
    act(() => root.render(<ProjectPage slug="meld" plan={{ ...plan, labels: ['Launch'] } as SpacePlan} todos={todos} comments={[]} team={team} today="2026-11-20" collaboratorId="c1" />))
    // Gone, not greyed: status, owner, settings, the talk, label editing.
    expect(host.querySelector('select[aria-label="Project status"]')).toBeNull()
    expect(host.querySelector('[data-project-owner] select')).toBeNull()
    expect(host.querySelector('[data-project-settings]')).toBeNull()
    expect(host.querySelector('[data-project-comments]')).toBeNull()
    expect(host.querySelector('[data-project-labels] input')).toBeNull()
    expect(host.querySelector('[data-project-labels]')!.textContent).toContain('Launch')
    expect(host.querySelector('[data-project-facts]')!.textContent).toBe('Active')
    expect(host.querySelector('[data-project-owner]')!.textContent).toContain('Emily Ross')
    // Their own to-do ticks and moves; a teammate's reads in words.
    expect(host.querySelector('input[aria-label="Done: Print signs"]')).not.toBeNull()
    expect(host.querySelector('input[aria-label="Done: Book the caterer"]')).toBeNull()
    expect(host.querySelector('select[aria-label=\'Status of "Book the caterer"\']')).toBeNull()
    await act(async () => (host.querySelector('input[aria-label="Done: Print signs"]') as HTMLInputElement).click())
    expect(todoActions.setTodoStatus).toHaveBeenCalledWith('meld', 'm', 'done')
    // A new to-do is their own, whoever the line names.
    const box = host.querySelector('input[aria-label="Add a to-do"]') as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setter.call(box, 'Order chairs @emily')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.querySelector('[data-project-add]')!.textContent).not.toContain('for Emily')
    // Opening a to-do shows no thread to post in.
    await act(async () => (host.querySelector('.plan-todo-open') as HTMLButtonElement).click())
    expect(host.querySelector('[data-testid="thread"]')).toBeNull()
  })
})
