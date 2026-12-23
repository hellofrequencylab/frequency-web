// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { exportPlan, startPlan, planStorageKey } from '@/lib/apps/plan-preview'

const h = vi.hoisted(() => ({ quote: vi.fn(), apply: vi.fn(), refresh: vi.fn() }))
vi.mock('./actions', () => ({ quoteSpacePlanMixChangeAction: h.quote, applySpacePlanMixChangeAction: h.apply }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: h.refresh }) }))
import { PlanMixChange } from './plan-mix-change'

const current = startPlan()
const bigger = { ...current, price: 149 }
let root: Root, host: HTMLElement
const click = (name: string) => act(async () => {
  [...host.querySelectorAll('button')].find((b) => b.textContent === name)!.click()
})
const show = (pending: { plan: typeof current; startsAt: string } | null = null) => act(async () =>
  root.render(<PlanMixChange slug="studio" mix={{ current, monthlyCents: 9900, interval: 'month', pending }} />))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.clearAllMocks()
  sessionStorage.clear()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

it('shows the charge and changes nothing until the owner confirms', async () => {
  sessionStorage.setItem(planStorageKey, exportPlan(bigger))
  h.quote.mockResolvedValue({ data: { when: 'now', dueNowCents: 1234, recurringCents: 14900, interval: 'month', startsAt: null } })
  h.apply.mockResolvedValue({ data: { when: 'now', dueNowCents: 0, recurringCents: 14900, interval: 'month', startsAt: null } })
  await show()
  await click('Price my saved mix')
  expect(host.textContent).toContain('$12.34 is charged now')
  expect(h.apply).not.toHaveBeenCalled()
  await click('Confirm this mix')
  expect(h.apply).toHaveBeenCalledWith('studio', expect.objectContaining({ price: 149 }))
  expect(host.querySelector('[role=status]')?.textContent).toContain('Your new mix is paid for')
})

it('says what to do with no saved mix, and never asks for a price', async () => {
  await show()
  await click('Price my saved mix')
  expect(host.querySelector('[role=alert]')?.textContent).toContain('plan builder')
  expect(h.quote).not.toHaveBeenCalled()
})

it('lets the owner keep the current mix while a smaller one waits, and shows a refusal', async () => {
  h.apply.mockResolvedValue({ error: 'Try again.' })
  await show({ plan: { ...current, price: 60 }, startsAt: '2027-01-20T12:00:00Z' })
  expect(host.textContent).toContain('$60')
  await click('Keep my current mix')
  expect(h.apply).toHaveBeenCalledWith('studio', current)
  expect(host.querySelector('[role=alert]')?.textContent).toBe('Try again.')
})
