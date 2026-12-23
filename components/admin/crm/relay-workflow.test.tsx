// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { referenceForReply } from '@/lib/crm/relay-faq'
import { ConversationComposer } from './conversation-composer'
import { SpaceConversationFollowUp } from './space-conversation-follow-up'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/app/(main)/admin/crm/conversations/actions', () => ({ sendConversationReply: vi.fn() }))

async function render(node: React.ReactNode) {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const rootElement = document.createElement('div')
  const root = createRoot(rootElement)
  await act(async () => root.render(node))
  const button = (name: string) => [...rootElement.querySelectorAll('button')].find(b => b.textContent?.trim() === name)
  const change = (name: string, value: string) => act(async () => {
    const select = rootElement.querySelector<HTMLSelectElement>('[aria-label="' + name + '"]')!
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  return { rootElement, button, change, done: () => act(() => root.unmount()) }
}

const task = {
  id: 'task', dueAt: null, dealId: 'deal', assigneeId: 'me', status: 'open', updatedAt: 'v1',
}
const props = {
  viewer: 'me', slug: 'studio', agents: [{ id: 'teammate', name: 'Sam' }],
  deals: [{ id: 'deal', title: 'Dinner' }],
}

it('requires an explicit choice and save before handing a new task to a teammate', async () => {
  const save = vi.fn().mockResolvedValue({ data: { existing: false } })
  const { button, change, done } = await render(
    <SpaceConversationFollowUp {...props} tasks={[{ ...task, status: 'done' }]} saveAction={save} />,
  )
  try {
    await change('Link to deal', 'deal')
    await change('Assign follow-up to', 'teammate')
    expect(save).not.toHaveBeenCalled()
    await act(async () => button('Save follow-up')!.click())
    expect(save).toHaveBeenCalledWith({ dealId: 'deal', assigneeId: 'teammate', days: 2, previousId: 'task' })
  } finally { done() }
})

it('allows completion on the reviewed version, and keeps an active deal from getting another task', async () => {
  const close = vi.fn().mockResolvedValue({ data: undefined })
  const { button, change, done } = await render(
    <SpaceConversationFollowUp {...props} tasks={[task]} saveAction={vi.fn()} completeAction={close} />,
  )
  try {
    await change('Link to deal', 'deal')
    expect(button('Save follow-up')).toBeUndefined()
    await act(async () => button('Mark done')!.click())
    expect(close).toHaveBeenCalledWith({ taskId: 'task', updatedAt: 'v1' })
  } finally { done() }
})

it('shows a campaign reference without letting a manager close someone else’s task', async () => {
  const context = { consent: 'Opted out.', campaigns: [{ id: 'q', subject: 'Retreat', related: true, at: '2026-12-08' }] }
  const { rootElement, button, done } = await render(
    <SpaceConversationFollowUp {...props} tasks={[{ ...task, assigneeId: 'teammate' }]} context={context}
      completeAction={vi.fn()} saveAction={vi.fn()} />,
  )
  try {
    expect(button('Mark done')).toBeUndefined()
    expect(rootElement.textContent).toContain('Sam')
    expect(rootElement.textContent).toContain('Opted out.')
    expect(rootElement.querySelector('a[href="/spaces/studio/settings/email#campaign-q"]')).toBeTruthy()
  } finally { done() }
})

const request = { direction: 'inbound', isInternal: false, body: 'Where is the visitor parking?' }
const note = { direction: 'internal', isInternal: true, body: 'Private question about invoices.' }
const faq = { id: '1', question: 'Where is visitor parking?', answer: 'Use the east lot.' }
const href = '/spaces/studio/manage?section=settings#space-faq-heading'
it('uses only an unanswered inbound question and refuses ambiguous sources', () => {
  expect(referenceForReply([note], [faq], href)).toBeUndefined()
  expect(referenceForReply([request, { ...request, direction: 'outbound' }], [faq], href)).toBeUndefined()
  expect(referenceForReply([request], [{ ...faq, question: 'Invoices?' }], href)?.source).toBeNull()
  expect(referenceForReply([request], [faq, { ...faq, id: '2', answer: 'South.' }], href)?.source).toBeNull()
})

it('quotes the operator FAQ only after a click, never in a private note or automatically sent', async () => {
  const send = vi.fn()
  const ref = referenceForReply([request, note], [faq], href)
  const { rootElement, button, done } = await render(
    <ConversationComposer conversationId="thread" counterpartName="Lee" sendAction={send} faqReference={ref} />,
  )
  try {
    expect(rootElement.querySelector('a')?.getAttribute('href')).toBe(href)
    const draft = rootElement.querySelector('textarea')!
    expect(draft.value).toBe('')
    await act(async () => button('Add to draft')!.click())
    expect(draft.value).toBe('Use the east lot.')
    expect(button('Add to draft')?.disabled).toBe(true)
    await act(async () => button('Note')!.click())
    expect(button('Add to draft')).toBeUndefined()
    expect(draft.value).toBe('')
    await act(async () => button('Reply')!.click())
    expect(draft.value).toBe('Use the east lot.')
    expect(send).not.toHaveBeenCalled()
  } finally { done() }
})

it('opens a private handoff note without sending, and isolates drafts when changing threads', async () => {
  const send = vi.fn()
  const faqReference = referenceForReply([request], [], href)
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const show = (id: string, scope = 'studio:manager') => act(async () => root.render(
    <ConversationComposer draftScope={scope} sourceMessageId="initial-question"
      draftAction={async () => ({ data: { draft: 'Review the parking question.' } })}
      conversationId={id} counterpartName="Sam" sendAction={send} faqReference={faqReference} />,
  ))
  const field = () => host.querySelector('textarea')!
  const click = (name: string) => act(async () => {
    const button = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === name)!
    button.click()
  })
  const fill = (value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), value)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
  try {
    await show('first')
    await fill('Guest reply')
    await click('Write a private note')
    expect(field().getAttribute('aria-label')).toBe('Internal note')
    expect(document.activeElement).toBe(field())
    expect(field().value).toBe('')
    await fill('Private directions')
    await click('Reply')
    expect(field().value).toBe('Guest reply')
    await show('second')
    expect(field().value).toBe('')
    await click('Note')
    expect(field().value).toBe('')
    expect(send).not.toHaveBeenCalled()
    await show('first', 'studio:second')
    expect(field().value).toBe('')
    await show('first', 'elsewhere:manager')
    expect(field().value).toBe('')
    await show('first')
    expect(field().value).toBe('Guest reply')
    await click('Coach my reply')
    expect(host.querySelector('a[href="#relay-message-initial-question"]')).toBeTruthy()
    expect(field().value).toBe('Guest reply')
    expect(send).not.toHaveBeenCalled()
    await click('Note')
    expect(field().value).toBe('Private directions')
    send.mockResolvedValue({ data: undefined })
    await click('Add note')
    await show('second')
    await show('first')
    expect(field().value).toBe('Guest reply')
    await click('Note')
    expect(field().value).toBe('')
    expect(send).toHaveBeenCalledWith({ conversationId: 'first', body: 'Private directions', isInternal: true })
  } finally {
    sessionStorage.clear()
    act(() => root.unmount())
    host.remove()
  }
})

it('does not attach old coaching to a newer question in the same conversation', async () => {
  const send = vi.fn()
  const host = document.createElement('div')
  const root = createRoot(host)
  const show = (id: string) => act(async () => root.render(
    <ConversationComposer conversationId="thread" sourceMessageId={id} counterpartName="Lee"
      draftAction={async () => ({ data: { draft: 'Check hours.' } })} sendAction={send} />,
  ))
  try {
    await show('first')
    await act(async () => { [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Coach my reply')!.click() })
    expect(host.querySelector('a[href="#relay-message-first"]')).toBeTruthy()
    await show('second')
    expect(host.textContent).not.toContain('Check hours.')
    expect(host.querySelector('a[href="#relay-message-second"]')).toBeNull()
    expect(send).not.toHaveBeenCalled()
  } finally { act(() => root.unmount()) }
})
