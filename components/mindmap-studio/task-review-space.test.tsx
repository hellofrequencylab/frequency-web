// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { observe } from '@/lib/analytics/observe'
import { TaskReview, outcome } from './task-review'
import { removeToDoAction, sendToDoAction } from '@/app/(main)/apps/mindmap-studio/actions'

// MOCKED: both server actions. This proves the Space choice on the screen: nothing can be sent until
// the member has picked a Space AND confirmed it, the chosen id travels with the send, and Undo asks
// for the same branch. What the server does with the choice is proven in lib/calendar/mindmap-tasks.test.ts.
vi.mock('@/app/(main)/apps/mindmap-studio/actions', () => ({ sendToDoAction: vi.fn(), removeToDoAction: vi.fn() }))
vi.mock('@/lib/analytics/observe', () => ({ observe: vi.fn() }))
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))
const send = vi.mocked(sendToDoAction)
const remove = vi.mocked(removeToDoAction)
const map = { slot: 3, mapId: '33333333-cccc-4333-8333-333333333333', title: 'Launch plan' }
const branches = [{ id: 'n1', label: 'Team', depth: 1, under: 'Launch plan' }]
const studio = { id: '11111111-1111-4111-8111-111111111111', name: 'Sample Studio' }
const second = { id: '22222222-2222-4222-8222-222222222222', name: 'Second Studio' }
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
const mount = (spaces: { id: string; name: string }[]) => act(() => root.render(<TaskReview profileId="current" map={map} branches={branches} connected spaces={spaces} />))
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(observe).mockClear()
  send.mockReset()
  remove.mockReset()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals() })

const select = () => host.querySelector<HTMLSelectElement>('select[name="space"]')!
const confirm = () => host.querySelector<HTMLInputElement>('input[name="confirm-space"]')!
const sendButton = () => host.querySelector<HTMLButtonElement>('li button[type="submit"]')!
const undoButton = () => [...host.querySelectorAll<HTMLButtonElement>('li button[type="button"]')].find(b => b.textContent?.includes('Undo'))
const note = () => host.querySelector('p[id^="todo-note-"]')!
const pick = (value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select(), value)
  select().dispatchEvent(new Event('change', { bubbles: true }))
})
const tick = () => act(async () => { confirm().click() })
const submit = () => act(async () => { host.querySelector<HTMLFormElement>('li form')!.requestSubmit() })

describe('Choosing the Space on the to-do review screen', () => {
  it('with several Spaces nothing is selected, and nothing sends until one is picked and confirmed', async () => {
    mount([studio, second])
    expect(select().value).toBe('')
    expect(confirm().disabled).toBe(true)
    expect(sendButton().disabled).toBe(true)
    expect(note().textContent).toBe('Choose a Space above and confirm it to send.')
    await submit()
    expect(send).not.toHaveBeenCalled()
    await pick(second.id)
    expect(sendButton().disabled).toBe(true)
    await tick()
    expect(sendButton().disabled).toBe(false)
    send.mockResolvedValue({ type: 'sent', status: 'created' })
    await submit()
    expect(send).toHaveBeenCalledWith('current', { slot: 3, mapId: map.mapId, ideaId: 'n1', title: 'Team', spaceId: second.id })
    expect(note().textContent).toBe(outcome.created)
  })

  it('with exactly one Space it is already selected, and the member still confirms', async () => {
    mount([studio])
    expect(host.textContent).toContain('New to-dos in Sample Studio are assigned to you with no due date.')
    expect(select().value).toBe(studio.id)
    expect(confirm().checked).toBe(false)
    expect(host.textContent).toContain('Yes, add my to-dos to the Calendar of Sample Studio')
    expect(sendButton().disabled).toBe(true)
    await submit()
    expect(send).not.toHaveBeenCalled()
    await tick()
    send.mockResolvedValue({ type: 'sent', status: 'created' })
    await submit()
    expect(send).toHaveBeenCalledWith('current', expect.objectContaining({ spaceId: studio.id }))
  })

  it('changing the Space asks for the confirmation again', async () => {
    mount([studio, second])
    await pick(studio.id)
    await tick()
    expect(sendButton().disabled).toBe(false)
    await pick(second.id)
    expect(confirm().checked).toBe(false)
    expect(sendButton().disabled).toBe(true)
  })

  it('with no eligible Space it says what to do and cannot send', async () => {
    mount([])
    expect(host.querySelector('select')).toBeNull()
    expect(host.textContent).toContain(outcome.noSpace)
    expect(sendButton().disabled).toBe(true)
    await submit()
    expect(send).not.toHaveBeenCalled()
  })

  it('shows the server\'s refusal of a Space on the row and lets the member try again', async () => {
    mount([studio])
    await tick()
    send.mockResolvedValue({ type: 'error', reason: 'space', message: 'You cannot add to-dos to that Space.' })
    await submit()
    expect(note().getAttribute('role')).toBe('alert')
    expect(note().textContent).toBe('You cannot add to-dos to that Space.')
    expect(sendButton().textContent).toContain('Try again')
    expect(undoButton()).toBeUndefined()
  })

  it('offers Undo after a to-do exists, removes it once, and says when it has to stay', async () => {
    mount([studio])
    await tick()
    send.mockResolvedValue({ type: 'sent', status: 'created' })
    await submit()
    expect(undoButton()!.getAttribute('aria-label')).toBe('Undo: remove the to-do for Team')
    remove.mockResolvedValue({ type: 'kept', message: 'The team has already picked this to-do up.' })
    await act(async () => { undoButton()!.click() })
    expect(remove).toHaveBeenCalledWith('current', { slot: 3, mapId: map.mapId, ideaId: 'n1' })
    expect(note().textContent).toBe('The team has already picked this to-do up.')
    // Send it again (a duplicate), then a clean removal.
    send.mockResolvedValue({ type: 'sent', status: 'duplicate' })
    await submit()
    expect(vi.mocked(observe).mock.calls).toEqual([['calendar_handoff', { tool: 'maps' }, { surface: 'tools', path: '/apps/mindmap-studio/to-dos' }]])
    remove.mockResolvedValue({ type: 'removed' })
    await act(async () => { undoButton()!.click() })
    expect(note().textContent).toBe(outcome.removed)
    expect(undoButton()).toBeUndefined()
  })
})
