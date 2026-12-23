// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/lib/spaces/memberships-actions', () => ({ setMembershipTiers: vi.fn() }))
vi.mock('@/components/pricing/upgrade-moment', () => ({ UpgradeMoment: () => null }))

import { MembershipTierForm } from './membership-tier-form'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  window.history.replaceState(null, '', '/')
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const show = (billingOn?: boolean) =>
  act(async () => root.render(<MembershipTierForm spaceId="s1" slug="river" initialTiers={[]} billingOn={billingOn} />))
const tiers = () => host.textContent?.match(/Tier \d+/g)?.length ?? 0

describe('the plan editor', () => {
  it('says members pay as they join once payments are live, and not before', async () => {
    await show(true)
    expect(host.textContent).toContain('Members pay this price as they join')
    expect(host.textContent).not.toContain('coming later')
    await show(false)
    expect(host.textContent).toContain('coming later')
  })

  it('opens a blank plan from the New plan link, and only one while it is still blank', async () => {
    await show()
    const before = tiers()
    const press = () =>
      act(async () => {
        window.history.replaceState(null, '', '#new-plan')
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      })
    await press()
    const after = tiers()
    expect(after).toBeGreaterThanOrEqual(Math.max(1, before))
    await press()
    expect(tiers()).toBe(after)
    expect(window.location.hash).toBe('')
  })
})
