// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const submit = vi.hoisted(() => vi.fn())
vi.mock('@/app/(main)/spaces/[slug]/contact-form-actions', () => ({ submitContactForm: submit }))
import { ContactFormBlock } from './contact-form-block'

const host = document.createElement('div')
let root: ReturnType<typeof createRoot>
const fill = (selector: string, value: string) => act(async () => {
  const field = host.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
  Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(field, value)
  field.dispatchEvent(new Event('input', { bubbles: true }))
})
const send = () => act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
const show = (concierge = true) => act(async () => root.render(<ContactFormBlock slug="studio"
  answers={concierge ? [{ question: 'Where is parking?', answer: 'Use the east lot.' }] : undefined}
  answerSource={{ name: 'East Studio', href: '/spaces/studio#faq' }} />))
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  document.body.append(host)
  root = createRoot(host)
  submit.mockReset().mockResolvedValue({ ok: true, message: 'ok' })
})
afterEach(() => { act(() => root.unmount()); host.remove(); sessionStorage.clear() })

it('says who published each answer, links to it, and sends nothing while the visitor looks', async () => {
  await show()
  await fill('input[type=search]', 'parking')
  expect(host.textContent).toContain('Published by East Studio.')
  expect(host.querySelector('details a')?.getAttribute('href')).toBe('/spaces/studio#faq')
  expect(submit).not.toHaveBeenCalled()
})
it('tells the visitor a person will answer once the question is sent', async () => {
  await show()
  await fill('input[type=email]', 'guest@example.test')
  await fill('textarea', 'Can I arrive late?')
  await send()
  expect(host.textContent).toContain('Your question went to the people who run East Studio. A person will reply by email.')
})
it('retries the same question under one id and gives changed words a new one', async () => {
  submit.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
  await show()
  await fill('input[type=email]', 'guest@example.test')
  await fill('textarea', 'Can I arrive late?')
  await send()
  expect(host.querySelector('[role=alert]')).toBeTruthy()
  await send()
  await fill('textarea', 'Can I arrive at nine?')
  await send()
  const ids = submit.mock.calls.map(([input]) => input.inquiryId)
  expect(ids[0]).toBeTruthy()
  expect(ids[1]).toBe(ids[0])
  expect(ids[2]).not.toBe(ids[0])
})
it('keeps the ordinary contact form as it was for a Space without Concierge', async () => {
  await show(false)
  await fill('input[type=email]', 'guest@example.test')
  await fill('textarea', 'Hello')
  await send()
  expect(submit.mock.calls[0][0].inquiryId).toBeUndefined()
  expect(host.textContent).not.toContain('A person will reply by email.')
})
