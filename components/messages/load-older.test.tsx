// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { useStickToBottom } from '@/components/ui/use-stick-to-bottom'
import { LoadOlder, useOlderMessages } from './load-older'
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

type M = { id: string; created_at: string }
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const row = (n: number): M => ({ id: uid(n), created_at: '2026-01-01T00:00:00Z' })
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => row(from + i))
const load = vi.fn()
let host: HTMLElement
const scrolled = vi.fn()

// Ten pixels a message, so the scroller's height follows what is drawn.
function Thread({ initial }: { initial: M[] }) {
  const [messages, setMessages] = useState(initial)
  const { ref, unpin } = useStickToBottom<HTMLDivElement>([messages.length])
  const older = useOlderMessages({ messages, setMessages, listRef: ref, unpin, load })
  return <div ref={(el) => { ref.current = el; if (el) { Object.defineProperty(el, 'scrollHeight', { get: () => el.querySelectorAll('i').length * 10, configurable: true }); el.scrollTo = scrolled as never } }}>
    <LoadOlder {...older} />{messages.map(x => <i key={x.id} />)}
  </div>
}
async function open(initial: M[]) {
  host = document.createElement('div'); document.body.append(host)
  await act(async () => createRoot(host).render(<Thread initial={initial} />))
}
const press = () => act(async () => { host.querySelector('button')!.click() })
afterEach(() => { host.remove(); vi.clearAllMocks() })

it('puts older messages above the reader without moving the line they were on', async () => {
  await open([...range(200, 300), { id: 'optimistic-1', created_at: 'x' }])
  const list = host.firstElementChild as HTMLElement
  list.scrollTop = 30
  load.mockResolvedValueOnce({ data: { messages: range(150, 201), hasMore: true } })
  await press()
  expect(load).toHaveBeenCalledWith({ created_at: '2026-01-01T00:00:00Z', id: uid(200) })
  expect(host.querySelectorAll('i')).toHaveLength(151)
  expect(list.scrollTop).toBe(30 + 500)
  expect(scrolled).not.toHaveBeenCalled()
  load.mockResolvedValueOnce({ data: { messages: [], hasMore: false } })
  await press()
  expect(host.querySelector('button')).toBeNull()
  expect(host.textContent).toContain('This is where the conversation starts.')
})

it('offers nothing on a short thread, and keeps the button after a failure', async () => {
  await open(range(0, 99))
  expect(host.querySelector('button')).toBeNull()
  host.remove()
  await open(range(0, 100))
  load.mockRejectedValueOnce(new Error('offline'))
  await press()
  expect(host.querySelector('[role=alert]')?.textContent).toContain('Try again')
  expect(host.querySelector('button')?.disabled).toBe(false)
})
