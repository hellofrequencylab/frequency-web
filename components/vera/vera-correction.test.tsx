// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { VeraFeedback } from './vera-answer'

const actions = vi.hoisted(() => ({ rateVeraReply: vi.fn(), sendVeraCorrection: vi.fn() }))
vi.mock('@/app/onboarding/vera-actions', () => actions)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const host = document.createElement('div')
const root = createRoot(host)
afterEach(() => {
  act(() => root.render(null))
  vi.resetAllMocks()
})
const button = (text: string) => Array.from(host.querySelectorAll('button')).find(b => b.textContent === text)!
const click = async (label: string) => { await act(async () => button(label).click()) }
const enterNote = () => act(() => {
  const field = host.querySelector('textarea')!
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Use the next tab.')
  field.dispatchEvent(new Event('input', { bubbles: true }))
})
async function start(saved: boolean) {
  actions.rateVeraReply.mockResolvedValue(saved)
  act(() => root.render(<VeraFeedback topic="calendar" guides={['example']} />))
  await click('Missed the mark')
  await click('Wrong information')
  expect(actions.rateVeraReply).toHaveBeenCalledWith('incorrect', 'calendar', ['example'])
  await click('Suggest a correction')
  enterNote()
  expect(button('Send to Support').disabled).toBe(true)
  act(() => host.querySelector('input')!.click())
  expect(button('Send to Support').disabled).toBe(false)
}
it('keeps the note separate from the rating and clears it on cancel', async () => {
  await start(true)
  await click('Cancel')
  await click('Suggest a correction')
  expect(host.querySelector('textarea')!.value).toBe('')
  expect(host.querySelector('input')!.checked).toBe(false)
  expect(actions.sendVeraCorrection).not.toHaveBeenCalled()
})
it('offers private support separately when analytics is off and confirms a note once', async () => {
  await start(false)
  actions.sendVeraCorrection.mockResolvedValue({ id: 'ticket', confirmed: true })
  expect(button('Try again')).toBeUndefined()
  const send = button('Send to Support')
  await act(async () => { send.click(); send.click() })
  expect(actions.sendVeraCorrection).toHaveBeenCalledTimes(1)
  expect(actions.sendVeraCorrection).toHaveBeenCalledWith('incorrect', 'Use the next tab.', true, ['example'])
  expect(actions.rateVeraReply).toHaveBeenCalledTimes(1)
  expect(host.querySelector('a')?.getAttribute('href')).toBe('/support/ticket')
  expect(host.textContent).toContain('received your correction')
})
it('keeps failed input for retry and directs a partial save to the same ticket', async () => {
  await start(true)
  actions.sendVeraCorrection.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ id: 'ticket', confirmed: false })
  await click('Send to Support')
  expect(host.querySelector('textarea')!.value).toBe('Use the next tab.')
  await click('Send to Support')
  expect(host.textContent).toContain('couldn’t confirm the note')
  expect(host.textContent).not.toContain('received your correction')
  expect(host.querySelector('textarea')!.readOnly).toBe(true)
  expect(host.querySelector('textarea')!.value).toBe('Use the next tab.')
  expect(button('Send to Support')).toBeUndefined()
})
