// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

// LIVE-4723: inside a Space the panel must use the Space's own actions, never the staff-only pair, and two
// quick presses of Send are one message.
const staff = vi.hoisted(() => ({ send: vi.fn(), load: vi.fn() }))
vi.mock('@/app/support-chat/operator-actions', () => ({ sendOperatorChatReplyAction: staff.send, loadOperatorChatHistoryAction: staff.load }))
vi.mock('@/lib/supabase/client', () => {
  const channel = { on: () => channel, subscribe: () => channel, send: vi.fn() }
  return { createClient: () => ({ channel: () => channel, removeChannel: vi.fn() }) }
})
vi.mock('@/lib/realtime/use-typing', () => ({ useTypingIndicator: () => ({ typingNames: [], notifyTyping: vi.fn(), stopTyping: vi.fn() }) }))

import { LiveChatBridge } from './live-chat-bridge'

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollTo = vi.fn() // jsdom has no scrolling
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

it('uses the Space actions and sends the same words once', async () => {
  const loadAction = vi.fn(async () => ({ data: { messages: [{ id: 'm0', author: 'visitor' as const, body: 'My scarf?', at: 'now' }] } }))
  const sendAction = vi.fn(async ({ body }: { conversationId: string; body: string }) => ({ data: { id: 'm1', author: 'staff' as const, body, at: 'now' } }))
  await act(async () => root.render(<LiveChatBridge chatRef="104" token="t" conversationId="conv-1" space={{ viewerName: 'Riverside', loadAction, sendAction }} />))
  expect(host.textContent).toContain('My scarf?')

  const box = host.querySelector('textarea')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'At the desk.')
    box.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const button = [...host.querySelectorAll('button')].at(-1)!
  await act(async () => { button.click(); button.click() })

  expect(sendAction).toHaveBeenCalledTimes(1)
  expect(sendAction).toHaveBeenCalledWith({ conversationId: 'conv-1', body: 'At the desk.' })
  expect(staff.load).not.toHaveBeenCalled()
  expect(staff.send).not.toHaveBeenCalled()
})
