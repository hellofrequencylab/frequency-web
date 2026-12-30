// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setDonationAsk } from '@/lib/spaces/donations-actions'
import { ok } from '@/lib/action-result'
import { DonationAskForm } from './donation-ask-form'

const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('@/lib/spaces/donations-actions', () => ({ setDonationAsk: vi.fn() }))

let root: ReturnType<typeof createRoot>
let host: HTMLDivElement

function field(id: string) {
  return host.querySelector<HTMLInputElement | HTMLTextAreaElement>('#donation-' + id)!
}

function fill(id: string, text: string) {
  const el = field(id)
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, text)
  act(() => { el.dispatchEvent(new Event('input', { bubbles: true })) })
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.clearAllMocks()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => { root.render(<DonationAskForm spaceId="test-space" slug="school" initialAsk={null} />) })
  fill('fund', 'Library')
  fill('fund-desc', 'Books for visitors')
  fill('picks', '12.50\n20')
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

it('keeps the visible ask in sync with the exact amounts, name and purpose being saved', async () => {
  let complete!: () => void
  vi.mocked(setDonationAsk).mockImplementationOnce(() => new Promise(resolve => {
    complete = () => resolve(ok())
  }))
  act(() => host.querySelector('form')!.requestSubmit())
  expect(setDonationAsk).toHaveBeenCalledWith('test-space', {
    fundLabel: 'Library', description: 'Books for visitors', suggestedAmountsCents: [1250, 2000], isActive: true,
  })
  for (const id of ['fund', 'fund-desc', 'picks']) expect(field(id).disabled).toBe(true)
  expect(host.querySelector<HTMLInputElement>('input[type=checkbox]')!.disabled).toBe(true)
  await act(async () => { complete() })
  expect(field('fund').disabled).toBe(false)
  expect(host.querySelector('[role=status]')?.textContent).toContain('Saved')
  fill('fund', 'More books')
  expect(host.querySelector('[role=status]')).toBeNull()
})

it('retains the editable ask after an interrupted save and accepts a retry', async () => {
  vi.mocked(setDonationAsk).mockRejectedValueOnce(new Error('private exception')).mockResolvedValueOnce(ok())
  await act(async () => host.querySelector('form')!.requestSubmit())
  expect(host.querySelector('[role=alert]')?.textContent).toContain('Try again')
  expect(host.textContent).not.toContain('private exception')
  expect(field('picks').value).toBe('12.50\n20')
  expect(refresh).not.toHaveBeenCalled()
  await act(async () => host.querySelector('form')!.requestSubmit())
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(host.querySelector('[role=alert]')).toBeNull()
})
