// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRedirectError } from 'next/dist/client/components/redirect'

// The breath-timer way in (LIVE-4669): a link that could not be sent says so and can be sent again, and a handle
// nobody could check is never called taken.

const m = vi.hoisted(() => ({ begin: vi.fn(), link: vi.fn(), check: vi.fn() }))
vi.mock('./feature-actions', () => ({ beginFeatureFunnelSignup: m.begin }))
vi.mock('@/app/sign-in/actions', () => ({ signInWithMagicLink: m.link }))
vi.mock('@/lib/onboarding/handle-check', () => ({ checkHandle: m.check }))
vi.mock('@/components/on-air/visualizer', () => ({ BreathVisualizer: () => null }))
vi.mock('@/lib/timer-audio', () => ({ chime: vi.fn() }))
vi.mock('@/components/analytics/track-provider', () => ({ trackClient: vi.fn() }))
vi.mock('@/lib/analytics/browser-policy', () => ({ browserAllowsAnalytics: () => false }))
vi.mock('@/components/frequency/auth/bot-check', () => ({ BotCheck: () => null }))

import FeatureFunnel from './feature-funnel'

let host: HTMLDivElement
let root: Root
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text))!
const press = (text: string) => act(async () => button(text).click())

async function open() {
  localStorage.setItem('fq_ff_lead_breathe', JSON.stringify({ name: 'Maya', email: 'maya@example.com', handle: '' }))
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root.render(<FeatureFunnel sequence="breathe" feature={{ pattern: 'box', zapsReward: 25 } as never} deferred />))
}

async function type(value: string) {
  const input = host.querySelector<HTMLInputElement>('input[placeholder="yourname"]')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => { await vi.advanceTimersByTimeAsync(500) })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  m.begin.mockResolvedValue({ ok: true })
  m.check.mockResolvedValue(true)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  localStorage.clear()
  sessionStorage.clear()
  vi.useRealTimers()
})

async function toReward() { await open(); await act(async () => { await vi.advanceTimersByTimeAsync(5_000) }); await press('Get my invitation'); await press('Skip') }
async function toJoin() { await toReward(); await press('Skip') }

describe('claiming a name', () => {
  it('stops on a taken name and says what to do', async () => {
    m.check.mockResolvedValue(false)
    await toReward()
    await type('maya')
    await press('Continue')
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('That name is taken')
  })
  it('does not call an unchecked name taken, and lets them go on', async () => {
    m.check.mockResolvedValue(null)
    await toReward()
    await type('maya')
    expect(host.textContent).toContain('could not check that name')
    expect(host.textContent).not.toContain('taken')
    await press('Continue')
    expect(host.textContent).toContain('You are @maya')
  })
  it('explains a name that is too short', async () => {
    await toReward()
    await type('ma')
    await press('Continue')
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('at least 3')
  })
})

describe('joining', () => {
  it.each([['begin'], ['link']] as const)('says the link was not sent when %s fails, and can try again', async (which) => {
    m[which].mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await toJoin()
    await press('Join now')
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('could not send your link')
    expect(button('Join now').disabled).toBe(false)
    await press('Join now')
    expect(host.querySelector('[role="alert"]')).toBeNull()
  })
  it('stays busy and shows no error while the redirect to the confirm page happens', async () => {
    m.link.mockRejectedValue(getRedirectError('/sign-in/confirm', 'push' as never))
    await toJoin()
    await press('Join now')
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(button('Sending your link').disabled).toBe(true)
  })
})
