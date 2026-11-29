// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/app/(main)/admin/crm/conversations/actions', () => ({ sendConversationReply: vi.fn() }))
import { ConversationComposer } from './conversation-composer'

// BOOK-022: Offer times adds real open times under what the owner wrote. Nothing is sent by the tap.
async function mount(offer?: (id: string) => Promise<{ data: { text: string } } | { error: string }>) {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const send = vi.fn(async () => ({ data: undefined }))
  await act(async () => root.render(<ConversationComposer conversationId="thread-A" counterpartName="Sam" sendAction={send} offerTimesAction={offer} />))
  const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label))
  const done = () => {
    act(() => root.unmount())
    host.remove()
  }
  return { host, send, button, done }
}

it('adds the times under the owner’s own words and sends only when they press Send', async () => {
  const offer = vi.fn(async () => ({ data: { text: 'Here are three open times:\nA\nB\nC' } }))
  const { host, send, button, done } = await mount(offer)
  try {
    const field = host.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Hi Sam, yes.')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => button('Offer times')!.click())
    expect(offer).toHaveBeenCalledWith('thread-A')
    expect(field.value).toBe('Hi Sam, yes.\n\nHere are three open times:\nA\nB\nC')
    expect(send).not.toHaveBeenCalled()
    await act(async () => button('Send reply')!.click())
    expect(send).toHaveBeenCalledWith({ conversationId: 'thread-A', body: 'Hi Sam, yes.\n\nHere are three open times:\nA\nB\nC', isInternal: false })
  } finally {
    done()
  }
})

it('says why when there is nothing to offer, and leaves the reply alone', async () => {
  const { host, button, done } = await mount(async () => ({ error: 'There are no open times to offer.' }))
  try {
    await act(async () => button('Offer times')!.click())
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('no open times')
    expect(host.querySelector('textarea')!.value).toBe('')
  } finally {
    done()
  }
})

it('shows no Offer times button where the action is not passed', async () => {
  const { button, done } = await mount(undefined)
  try {
    expect(button('Offer times')).toBeUndefined()
  } finally {
    done()
  }
})
