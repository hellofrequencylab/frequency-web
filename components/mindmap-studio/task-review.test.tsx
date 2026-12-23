// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TaskReview, outcome } from './task-review'
import { sendToDoAction } from '@/app/(main)/apps/mindmap-studio/actions'

// MOCKED: the server action is a stand-in, so this proves what the screen shows and sends for
// each answer. The answers themselves are proven in lib/mindmap-studio/task-review.test.ts.
vi.mock('@/app/(main)/apps/mindmap-studio/actions', () => ({ sendToDoAction: vi.fn() }))
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))
const send = vi.mocked(sendToDoAction)
const map = { slot: 3, mapId: '33333333-cccc-4333-8333-333333333333', title: 'Launch plan' }
const branches = [
  { id: 'n1', label: 'Team', depth: 1, under: 'Launch plan' },
  { id: 'n2', label: 'Invite members', depth: 2, under: 'Team' },
]
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
function mount(props: Partial<Parameters<typeof TaskReview>[0]> = {}) {
  act(() => root.render(<TaskReview profileId="current" map={map} branches={branches} connected {...props} />))
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  send.mockReset()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals() })

const row = (i: number) => host.querySelectorAll('li')[i]
const title = (i: number) => row(i).querySelector<HTMLInputElement>('input[name="title"]')!
const press = (i: number) => row(i).querySelector<HTMLButtonElement>('button[type="submit"]')!
const note = (i: number) => row(i).querySelector('p[id^="todo-note-"]')!
async function type(el: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const submit = (i: number) => act(async () => { row(i).querySelector('form')!.requestSubmit() })

describe('To-do review screen', () => {
  it('lists each branch with a named title field and its own send button, reachable by keyboard alone', () => {
    mount({ focus: 'n2' })
    expect(host.querySelectorAll('li')).toHaveLength(2)
    expect(title(0).value).toBe('Team')
    // Every field has a real label, and every button says which branch it sends.
    for (const i of [0, 1]) {
      expect(host.querySelector('label[for="' + title(i).id + '"]')?.textContent).toBe('To-do title for ' + branches[i].label)
      expect(press(i).getAttribute('aria-label')).toBe('Send to-do for ' + branches[i].label)
      expect(title(i).form).toBe(press(i).form)
      expect(title(i).getAttribute('aria-describedby')).toBe(note(i).id)
    }
    // Nothing is taken out of the tab order, and nothing needs a pointer.
    expect(host.querySelector('[tabindex="-1"]')).toBeNull()
    expect([...host.querySelectorAll('input, button')].every(el => !(el as HTMLButtonElement).disabled)).toBe(true)
    // Arriving from a branch in the studio puts the cursor in that branch's title.
    expect(document.activeElement).toBe(title(1))
    expect(host.textContent).toContain('Only the title you approve here is sent')
    expect(host.textContent).not.toContain('not switched on')
  })
  it('sends the reviewed title with the map it was reviewed from, and says created only when it was', async () => {
    mount()
    send.mockResolvedValueOnce({ type: 'sent', status: 'created' })
    await type(title(0), 'Call the team')
    await submit(0)
    expect(send).toHaveBeenCalledWith('current', { slot: 3, mapId: map.mapId, ideaId: 'n1', title: 'Call the team' })
    expect(note(0).textContent).toBe(outcome.created)
    expect(note(0).getAttribute('role')).toBe('status')
    expect(note(1).textContent).toBe('')
    // Pressing again is safe and the screen says nothing was added twice.
    send.mockResolvedValueOnce({ type: 'sent', status: 'duplicate' })
    await submit(0)
    expect(note(0).textContent).toBe(outcome.duplicate)
    expect(send).toHaveBeenCalledTimes(2)
  })
  it('never says a to-do was created when the request was held', async () => {
    mount({ connected: false })
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Sending is not switched on yet')
    send.mockResolvedValue({ type: 'sent', status: 'held' })
    await submit(0)
    await submit(1)
    for (const i of [0, 1]) {
      expect(note(i).textContent).toBe(outcome.held)
      expect(note(i).textContent).toMatch(/^Not sent\./)
      expect(note(i).textContent).toContain('no to-do was created')
    }
    for (const claim of [outcome.created, outcome.duplicate, 'was added', 'Already sent']) expect(host.textContent).not.toContain(claim)
    // The button stays a plain "Send to-do": a held row is not marked as done.
    expect(press(0).textContent).toBe('Send to-do')
    expect(outcome.held).not.toMatch(/\b(added|sent\. This)\b/)
  })
  it('blocks a second press while one is in flight', async () => {
    mount()
    let finish!: (v: { type: 'sent'; status: 'created' }) => void
    send.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await submit(0)
    expect(press(0).disabled).toBe(true)
    expect(press(0).getAttribute('aria-busy')).toBe('true')
    expect(note(0).textContent).toBe('Sending…')
    await submit(0)
    expect(send).toHaveBeenCalledTimes(1)
    // The other row is still usable while this one waits.
    expect(press(1).disabled).toBe(false)
    await act(async () => finish({ type: 'sent', status: 'created' }))
    expect(press(0).disabled).toBe(false)
    expect(note(0).textContent).toBe(outcome.created)
  })
  it('recovers from each kind of failure: fix the title, try again, reload the map, or sign in again', async () => {
    mount()
    send.mockResolvedValueOnce({ type: 'error', reason: 'title', message: 'Give the to-do a title of up to 100 characters.' })
    await submit(0)
    expect(note(0).getAttribute('role')).toBe('alert')
    expect(note(0).textContent).toContain('up to 100 characters')
    expect(title(0).getAttribute('aria-invalid')).toBe('true')
    expect(press(0).textContent).toBe('Try again')
    // Editing the title clears the complaint.
    await type(title(0), 'Shorter')
    expect(note(0).textContent).toBe('')
    expect(title(0).getAttribute('aria-invalid')).toBeNull()
    // The network drops: the row says so, keeps the wording, and the same button retries.
    send.mockRejectedValueOnce(new Error('offline'))
    await submit(0)
    expect(note(0).textContent).toBe(outcome.offline)
    expect(title(0).value).toBe('Shorter')
    send.mockResolvedValueOnce({ type: 'error', reason: 'unavailable', message: 'Could not send this to-do. Nothing was sent twice and your map has not changed. Try again.' })
    await submit(0)
    expect(press(0).getAttribute('aria-label')).toBe('Try again: send to-do for Team')
    send.mockResolvedValueOnce({ type: 'sent', status: 'created' })
    await submit(0)
    expect(note(0).textContent).toBe(outcome.created)
    expect(send).toHaveBeenLastCalledWith('current', expect.objectContaining({ title: 'Shorter' }))
    expect(host.querySelector('a')).toBeNull()
    // The map changed underneath the page: one notice with a way to reload it.
    send.mockResolvedValueOnce({ type: 'error', reason: 'changed', message: 'This map has changed since you opened this page.' })
    await submit(1)
    expect(host.querySelector('div[role="alert"] a')?.getAttribute('href')).toBe('/apps/mindmap-studio/to-dos?map=3')
    expect(host.querySelector('div[role="alert"]')?.textContent).toContain('Reload this map')
  })
  it('sends a signed-out or switched account to sign in, and shows nothing as sent', async () => {
    mount()
    send.mockResolvedValueOnce({ type: 'error', reason: 'denied', message: 'Sign in again with the account that opened this page.' })
    await submit(0)
    const notice = host.querySelector('div[role="alert"]')!
    expect(notice.textContent).toContain('Sign in again with the account that opened this page.')
    expect(notice.querySelector('a')?.getAttribute('href')).toBe('/sign-in')
    expect(host.textContent).not.toContain(outcome.created)
  })
})
