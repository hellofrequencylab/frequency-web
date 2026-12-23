// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

// LIVE-2777: a Deal project's drawer leads with the deal. Every stage is one chip and a tap moves the
// deal; value and close date save only when changed; the message box sits right under it, Vera's draft
// already written.

const deal = {
  id: 'd1',
  title: 'Sheri Brinks',
  value: 450,
  currency: 'USD',
  stageId: 's1',
  stageName: 'Lead',
  status: 'open',
  expectedCloseDate: null,
  href: '/spaces/frequency/crm/deals/d1',
}
const stages = [
  { id: 's1', name: 'Lead', kind: 'open' },
  { id: 's2', name: 'Contacted', kind: 'open' },
  { id: 's3', name: 'Won', kind: 'won' },
]
const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  make: vi.fn(),
  move: vi.fn(async (): Promise<{ data: null } | { error: string }> => ({ data: null })),
  update: vi.fn(async () => ({ data: null })),
}))
vi.mock('./project-deal-actions', () => ({ loadProjectDeal: mocks.load, makeProjectADeal: mocks.make }))
vi.mock('../../crm/deal-actions', () => ({ updateSpaceDeal: mocks.update }))
vi.mock('../../crm/stage-actions', () => ({ moveSpaceDeal: mocks.move }))
vi.mock('./deal-email-composer', () => ({ DealEmailComposer: () => <section data-deal-email>message box</section> }))
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))

import { ProjectDealSection } from './project-deal-section'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  Object.values(mocks).forEach((m) => m.mockClear())
  mocks.load.mockImplementation(async () => ({ data: { available: true, deal, stages, canEdit: true } }))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const chip = (name: string) => [...host.querySelectorAll('[data-deal-stages] button')].find((b) => b.textContent === name) as HTMLButtonElement

describe('The deal on a project', () => {
  it('shows every stage as a chip, moves on a tap, and opens the message box under it', async () => {
    await act(async () => root.render(<ProjectDealSection slug="frequency" planId="p1" readOnly={false} />))
    expect(host.querySelectorAll('[data-deal-stages] button')).toHaveLength(3)
    expect(chip('Lead').getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('[data-deal-email]')).toBeTruthy()
    // Nothing to save until a field changes.
    expect([...host.querySelectorAll('button')].some((b) => b.textContent === 'Save')).toBe(false)

    await act(async () => chip('Contacted').click())
    expect(mocks.move).toHaveBeenCalledWith('frequency', 'd1', 's2', deal.stageId)
    expect(chip('Contacted').getAttribute('aria-pressed')).toBe('true')
    expect(host.textContent).toContain('Moved to Contacted.')
  })

  it('puts the stage back and says so when a teammate moved the deal first', async () => {
    mocks.move.mockImplementationOnce(async () => ({ error: 'A teammate moved this deal.' }))
    await act(async () => root.render(<ProjectDealSection slug="frequency" planId="p1" readOnly={false} />))
    await act(async () => chip('Contacted').click())
    expect(chip('Lead').getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('A teammate moved this deal.')
  })

  it('offers to make a project a deal when it has none', async () => {
    mocks.load.mockImplementation(async () => ({ data: { available: true, deal: null, stages, canEdit: true } }))
    await act(async () => root.render(<ProjectDealSection slug="frequency" planId="p1" readOnly={false} />))
    expect(host.textContent).toContain('Make this a deal')
    expect(host.querySelector('[data-deal-email]')).toBeNull()
  })
})
