// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { NeedsYouModel, NeedsYouTodo } from '@/lib/work/needs-you-core'

// DRAG FROM TODAY ONTO THE WEEK. The real board and the real week grid, with the calendar's to-do write
// replaced by a recorder: a to-do dragged from the list onto a day asks moveSpaceTodo for that day,
// shows under that day at once, says where it went with an Undo, and Undo is one write that puts it
// back. A refused write takes it off the grid again, and a person who can only read cannot pick one up.

const move = vi.fn()
const tick = vi.fn(async (): Promise<unknown> => ({ ok: true }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }))
vi.mock('@/app/(main)/spaces/[slug]/settings/calendar/task-actions', () => ({
  moveSpaceTodo: (...args: unknown[]) => move(...args),
  assignPlanTodo: async () => ({ ok: true }),
  setSpaceTaskDone: () => tick(),
}))
vi.mock('@/app/(main)/spaces/[slug]/settings/calendar/pencil-actions', () => ({ addQuickItem: async () => ({ ok: true }) }))
vi.mock('@/app/(main)/inbox/actions', () => ({ archiveNotice: async () => {} }))

const { TodayBoard } = await import('./today-board')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const space = { id: 's1', slug: 'royal-temple', name: 'Royal Temple' }
const row: NeedsYouTodo = {
  kind: 'todo',
  id: 't1',
  title: 'Call the venue',
  due: null,
  dueLabel: null,
  overdue: false,
  assignee: null,
  mine: true,
  parent: null,
  href: '/x',
  claimable: false,
  sharedFrom: null,
  startMin: null,
  estMinutes: null,
  space,
}
const model: NeedsYouModel = {
  sections: [{ key: 'later', title: 'Later', rows: [row] }],
  counts: { overdue: 0, today: 0, tagged: 0, waiting: 0, unscheduled: 1, decide: 0, soon: 0, total: 1 },
  unclaimed: 0,
  summary: '1 not scheduled yet',
  today: '2026-12-01',
}

let root: Root | null = null
let host: HTMLDivElement | null = null

async function mount(canEdit = true) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root!.render(<TodayBoard model={model} viewerId="me" viewer={{ name: 'Maya', avatarUrl: null }} canEdit={canEdit} />)
  })
}

function fire(el: Element, type: string, props: Record<string, unknown> = {}) {
  const ev = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(ev, { clientY: 0, relatedTarget: null, dataTransfer: { setData() {}, effectAllowed: '', dropEffect: '' } }, props)
  el.dispatchEvent(ev)
}

const item = () => document.querySelector<HTMLElement>('[data-today-row="todo"]')!
const slot = (id: string) => document.querySelector<HTMLElement>(`[data-week-slot="${id}"]`)!

async function dragTo(id: string) {
  await act(async () => {
    fire(item(), 'dragstart')
    await new Promise((r) => setTimeout(r, 0))
  })
  await act(async () => {
    fire(slot(id), 'dragover')
    fire(slot(id), 'drop')
  })
}

beforeEach(() => move.mockReset())
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = null
  host = null
})

describe('drag from Today onto the Week', () => {
  it('moves the to-do to that day through the calendar’s write, shows it there, and Undo puts it back', async () => {
    move.mockResolvedValue({ ok: true })
    await mount()
    expect(document.querySelector('[data-today-week]')).not.toBeNull()
    expect(document.querySelectorAll('[data-week-slot]')).toHaveLength(7)
    expect(item().getAttribute('draggable')).toBe('true')
    await dragTo('2026-12-02')
    expect(move).toHaveBeenCalledWith('royal-temple', 't1', '2026-12-02', null)
    expect(slot('2026-12-02').querySelector('[data-week-chip="t1"]')).not.toBeNull()
    const status = document.querySelector('[role="status"]')!
    expect(status.textContent).toMatch(/Moved to .*Dec 2\./)
    await act(async () => {
      status.querySelector('button')!.click()
    })
    expect(move).toHaveBeenLastCalledWith('royal-temple', 't1', null, null)
    expect(document.querySelector('[data-week-chip="t1"]')).toBeNull()
  })

  it('moves from the row’s Move menu too, for a phone and the keyboard', async () => {
    move.mockResolvedValue({ ok: true })
    await mount()
    await act(async () => {
      document.querySelector<HTMLElement>('[aria-label^="Move:"]')!.click()
    })
    const tomorrow = [...document.querySelectorAll<HTMLElement>('[data-today-move] button')].find((b) => b.textContent === 'Tomorrow')!
    await act(async () => {
      tomorrow.click()
    })
    expect(move).toHaveBeenCalledWith('royal-temple', 't1', '2026-12-02', null)
  })

  it('takes a refused move back off the week and says why', async () => {
    move.mockResolvedValue({ error: 'That to-do could not be moved.' })
    await mount()
    await dragTo('2026-12-02')
    expect(document.querySelector('[data-week-chip="t1"]')).toBeNull()
    expect(document.querySelector('[role="alert"]')?.textContent).toBe('That to-do could not be moved.')
  })

  it('lets a person who can only read see the week but pick nothing up', async () => {
    await mount(false)
    expect(document.querySelector('[data-today-week]')).not.toBeNull()
    expect(item().getAttribute('draggable')).toBeNull()
    expect(document.querySelector('[aria-label^="Move:"]')).toBeNull()
  })

  it('unticks a to-do and says so when the connection drops', async () => {
    tick.mockRejectedValueOnce(new Error('An unexpected response was received from the server.'))
    await mount()
    const box = () => host!.querySelector<HTMLInputElement>('input[type=checkbox]')!
    await act(async () => {
      box().click()
    })
    expect(box().checked).toBe(false)
    expect(host!.textContent).toContain('That did not save. Check your connection and try again.')
  })
})
