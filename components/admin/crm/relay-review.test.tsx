// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { ConversationComposer } from './conversation-composer'
import { ConversationTriage } from './conversation-triage'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/app/(main)/admin/crm/conversations/actions', () => ({ sendConversationReply: vi.fn(), setConversationTriage: vi.fn() }))

let root: ReturnType<typeof createRoot>
const host = document.createElement('div')
const show = (node: React.ReactNode) => act(async () => root.render(node))
const button = (name: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === name)
const click = (name: string) => act(async () => button(name)!.click())
const fill = (value: string) => act(async () => {
  const field = host.querySelector('textarea')!
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, value)
  field.dispatchEvent(new Event('input', { bubbles: true }))
})
function mount() {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  document.body.append(host)
  root = createRoot(host)
}
afterEach(() => { act(() => root.unmount()); host.remove(); sessionStorage.clear() })

it('suggests a priority with its source and changes nothing until the person uses it', async () => {
  mount()
  const triage = vi.fn(async () => ({ data: undefined }))
  const node = (source: string) => <ConversationTriage conversationId="t" status="open" priority="normal" assignedTo={null} agents={[]}
    sourceMessageId={source} triageAction={triage} aiTriageAction={async () => ({ data: { priority: 'high', reason: 'A deposit is due.' } })} />
  await show(node('q1'))
  await click('Manage')
  await click('Suggest priority')
  expect(host.textContent).toContain('A deposit is due.')
  expect(host.querySelector('a[href="#relay-message-q1"]')).toBeTruthy()
  expect(triage).not.toHaveBeenCalled()
  await click('Dismiss')
  expect(host.textContent).not.toContain('A deposit is due.')
  expect(triage).not.toHaveBeenCalled()
  await click('Suggest priority')
  await show(node('q2')) // A newer question retires advice about the older one.
  expect(host.textContent).not.toContain('A deposit is due.')
  await click('Suggest priority')
  await click('Use this priority')
  expect(triage).toHaveBeenCalledExactlyOnceWith({ conversationId: 't', priority: 'high' })
})

it('restores an overwritten draft, keeps replies apart from notes, and forgets both once sent', async () => {
  mount()
  const send = vi.fn(async () => ({ data: undefined }))
  const node = (id: string) => <ConversationComposer draftScope="studio:me" conversationId={id} counterpartName="Lee" sendAction={send} />
  await show(node('first'))
  await fill('The full directions to the studio.')
  await fill('')
  await click('Note')
  await click('Earlier drafts')
  expect(host.textContent).toContain('No earlier versions yet.')
  await click('Reply')
  await fill('Short')
  await click('Earlier drafts')
  await click('Restore')
  expect(host.querySelector('textarea')!.value).toBe('The full directions to the studio.')
  await click('Earlier drafts')
  expect(host.querySelector('[aria-label="Earlier drafts"]')?.textContent).toContain('Short')
  await show(node('second'))
  await click('Earlier drafts')
  expect(host.textContent).toContain('No earlier versions yet.')
  await show(node('first'))
  expect(send).not.toHaveBeenCalled()
  await click('Send reply')
  await click('Earlier drafts')
  expect(host.textContent).toContain('No earlier versions yet.')
})
