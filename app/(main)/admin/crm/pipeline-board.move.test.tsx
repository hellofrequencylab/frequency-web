// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CrmDeal, CrmStage } from '@/lib/crm/pipeline-core'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
import { DealsBoard } from './pipeline-board'

const stages: CrmStage[] = [
  { id: 'new', name: 'New', kind: 'open', sort_order: 0 },
  { id: 'talk', name: 'Talking', kind: 'open', sort_order: 1 },
]
const deal = { id: 'd1', title: 'Retreat', stage_id: 'new', status: 'open', value: 10, currency: 'USD' } as CrmDeal
const move = vi.fn()
let root: Root
beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  root = createRoot(document.body.appendChild(document.createElement('div')))
  move.mockReset().mockResolvedValue({ error: 'Someone moved this deal while you had it open.' })
  await act(async () => root.render(<DealsBoard stages={stages} deals={[deal]} moveDeal={move} />))
})
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = '' })

it('sends the stage on screen with a move, and shows why a move was refused', async () => {
  await act(async () => { (document.querySelector('[aria-label="Move to Talking"]') as HTMLButtonElement).click() })
  expect(move).toHaveBeenCalledWith('d1', 'talk', 'new')
  expect(document.body.textContent).toContain('Someone moved this deal')
})

it('shows each inquiry and its value once, including missing stages, without a fake move destination', async () => {
  const deals = [deal, { ...deal, stage_id: null, title: 'Workshop', value: 20, id: 'd2' },
    { ...deal, stage_id: 'removed', title: 'Gathering', value: 30, id: 'd3' }]
  await act(async () => root.render(<DealsBoard stages={stages} deals={deals} moveDeal={move} />))
  const first = document.querySelector('[aria-label="New, 1 deal"]')
  const unplaced = document.querySelector('[aria-label="No stage, 2 deals"]')
  expect(first?.textContent).toContain('Retreat')
  expect(first?.textContent).toContain('$10')
  expect(unplaced?.textContent).toContain('Workshop')
  expect(unplaced?.textContent).toContain('Gathering')
  expect(unplaced?.textContent).toContain('$50')
  expect(document.querySelector('[aria-label="Move to No stage"]')).toBeNull()
  await act(async () => { unplaced!.querySelector<HTMLButtonElement>('[aria-label="Move to New"]')!.click() })
  expect(move).toHaveBeenCalledWith('d2', 'new', null)
})

it('prices a guest inquiry once, leaves the original thread reachable and keeps currencies apart', async () => {
  const add = vi.fn().mockResolvedValue({ ok: true, id: 'guest' })
  const inquiries = [{ threadId: 'thread', dealId: 'guest', title: 'Inquiry #12', href: '/spaces/here/crm/conversations?id=thread' }]
  await act(async () => root.render(<DealsBoard stages={stages} deals={[deal]} addDeal={add} inquiries={inquiries} />))
  expect(document.querySelector('a')?.getAttribute('href')).toBe(inquiries[0].href)
  await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Set stage and value for Inquiry #12"]')!.click())
  const value = document.querySelector<HTMLInputElement>('input[aria-label="Value"]')!
  expect(value.required).toBe(true)
  expect(document.querySelector('input[aria-label="Contact"]')).toBeNull()
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(value, '25.75')
    value.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => document.querySelector('form')!.requestSubmit())
  expect(add).toHaveBeenCalledWith(expect.objectContaining({ inquiryThreadId: 'thread', stageId: 'new', value: 25.75 }))
  const deals = [deal, { ...deal, id: 'guest', value: 25.75, currency: 'EUR' }]
  await act(async () => root.render(<DealsBoard stages={stages} deals={deals} addDeal={add} inquiries={inquiries} />))
  expect(document.querySelector('[aria-label="Guest inquiries"]')).toBeNull()
  expect(document.body.textContent).toContain('Open Inquiry #12 in Relay')
  expect(document.body.textContent).toContain('$10 · €25.75')
  expect(document.body.textContent).not.toContain('$36')
})
