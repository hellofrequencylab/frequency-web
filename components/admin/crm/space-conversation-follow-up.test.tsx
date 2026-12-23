// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/app/(main)/admin/crm/conversations/actions', () => ({ sendConversationReply: vi.fn() }))
import { ConversationComposer } from './conversation-composer'
import { SpaceConversationFollowUp } from './space-conversation-follow-up'

async function mounted(ui: React.ReactNode) {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(ui))
  const click = async (name: string) => act(async () => {
    ;[...host.querySelectorAll('button')].find(b => b.textContent?.trim() === name)!.click()
  })
  return { host, click, done: () => { act(() => root.unmount()); host.remove() } }
}
it('keeps private notes out of replies and preserves a failed reply for retry', async () => {
  const send = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ data: undefined })
  const { host, click, done } = await mounted(<ConversationComposer conversationId="thread" counterpartName="Lee" sendAction={send} />)
  try {
    const field = host.querySelector('textarea')!
    const type = async (value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, value)
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await type('Hi Lee')
    await click('Note')
    expect(field.value).toBe('')
    await type('Internal handoff')
    await click('Reply')
    expect(field.value).toBe('Hi Lee')
    await click('Send reply')
    expect(host.querySelector('[role=alert]')).toBeTruthy()
    expect(field.value).toBe('Hi Lee')
    await click('Send reply')
    expect(field.value).toBe('')
    expect(send).toHaveBeenLastCalledWith({ conversationId: 'thread', isInternal: false, body: 'Hi Lee' })
    await click('Note')
    expect(field.value).toBe('Internal handoff')
  } finally { done() }
})

it('waits for approval, shows failure, then links to the chosen deal on retry', async () => {
  const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ data: { existing: false } })
  const { host, click, done } = await mounted(
    <SpaceConversationFollowUp slug="studio" saveAction={save} deals={[{ id: '1', title: 'Workshop' }]} />,
  )
  try {
    const deal = host.querySelector<HTMLSelectElement>('[aria-label="Link to deal"]')!
    await act(async () => { deal.value = '1'; deal.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(save).not.toHaveBeenCalled()
    await click('Save follow-up')
    expect(host.querySelector('[role=alert]')).toBeTruthy()
    expect(deal.value).toBe('1')
    await click('Save follow-up')
    expect(save).toHaveBeenLastCalledWith({ dealId: '1', days: 2 })
    expect(host.querySelector('a[href="/spaces/studio/crm/deals/1"]')).toBeTruthy()
  } finally { done() }
})
