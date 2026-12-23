// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRedirectError } from 'next/dist/client/components/redirect'

// The longer way in, when something fails (LIVE-4670): every button comes back with a reason, a successful redirect is
// never shown as an error, and a handle nobody could check does not trap anyone on the step.

const m = vi.hoisted(() => ({ finish: vi.fn(), stash: vi.fn(), link: vi.fn(), google: vi.fn(), check: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/join',
}))
vi.mock('./actions', () => ({ completeInduction: m.finish, stashPendingInduction: m.stash }))
vi.mock('./lead-actions', () => ({ captureLead: async () => ({}), updateLead: async () => ({}) }))
vi.mock('./persona-log', () => ({ logPersonaSelection: async () => ({}) }))
vi.mock('@/app/(main)/settings/profile/actions', () => ({ uploadProfileImageAction: async () => '' }))
vi.mock('@/app/sign-in/actions', () => ({ signInWithMagicLink: m.link, signInWithGoogle: m.google }))
vi.mock('@/lib/onboarding/handle-check', () => ({ checkHandle: m.check }))
vi.mock('@/lib/theme/design', async (real) => ({ ...(await real<object>()), SITE_DESIGN: 'dawn' }))
vi.mock('@/components/frequency/auth/bot-check', () => ({ BotCheck: () => null }))

const { default: FunnelInduction } = await import('./induction')
const { finishProblem, HANDLE_TAKEN } = await import('./free-handle')

let host: HTMLDivElement
let root: Root
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!
const alert = () => host.querySelector('[role="alert"]')?.textContent ?? null

async function open(props: Record<string, unknown>) {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root.render(<FunnelInduction initialDisplayName="Maya Lee" parkedHandle="mayalee" {...props} />))
}
async function email(value: string) {
  const input = host.querySelector<HTMLInputElement>('input[type="email"]')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
/** The main button of the last step: the one right before Back. */
const last = () => [...host.querySelectorAll('button')].find((b) => b.nextElementSibling?.textContent === 'Back')!
const click = (b: HTMLButtonElement) => act(async () => b.click())

beforeEach(() => {
  vi.clearAllMocks()
  m.stash.mockResolvedValue(undefined)
  m.check.mockResolvedValue(true)
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers() })

describe('finishing while signed in', () => {
  it('shows the reason the server gave and gives the button back', async () => {
    m.finish.mockResolvedValue({ error: HANDLE_TAKEN })
    await open({ initialBeat: 3 })
    await click(last())
    expect(alert()).toBe(HANDLE_TAKEN)
    expect(last().disabled).toBe(false)
  })
  it('says a dropped connection in plain words', async () => {
    m.finish.mockRejectedValue(new TypeError('Failed to fetch'))
    await open({ initialBeat: 3 })
    await click(last())
    expect(alert()).toContain('could not save your profile')
    expect(alert()).not.toContain('fetch')
  })
  it('never shows the redirect of a finished join as an error', async () => {
    m.finish.mockRejectedValue(getRedirectError('/feed?welcome=vera', 'push' as never))
    await open({ initialBeat: 3 })
    await click(last())
    expect(alert()).toBeNull()
    expect(last().disabled).toBe(true)
  })
  it('names a taken handle and hides anything internal', () => {
    expect(finishProblem(new Error(HANDLE_TAKEN))).toBe(HANDLE_TAKEN)
    expect(finishProblem(new Error('duplicate key value'))).toContain('could not save your profile')
  })
})

describe('signing in at the last step', () => {
  it('gives the buttons back when the answers could not be parked', async () => {
    await open({ initialBeat: 3, deferred: true })
    m.stash.mockRejectedValue(new TypeError('Failed to fetch'))
    await click(button('Continue with Google'))
    expect(m.google).not.toHaveBeenCalled()
    expect(alert()).toContain('could not sign you in')
    expect(button('Continue with Google').disabled).toBe(false)
  })
  it('gives them back when the link could not be sent, and stays quiet on the redirect', async () => {
    await open({ initialBeat: 3, deferred: true })
    await email('maya@example.com')
    m.link.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await click(button('Step in'))
    expect(alert()).toContain('could not sign you in')
    m.link.mockRejectedValueOnce(getRedirectError('/sign-in/confirm', 'push' as never))
    await click(button('Step in'))
    expect(alert()).toBeNull()
    expect(button('Continue with Google').disabled).toBe(true)
  })
})

describe('choosing a handle', () => {
  const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(600) })
  it('lets them continue when nobody answered the check, and says so', async () => {
    vi.useFakeTimers()
    m.check.mockResolvedValue(null)
    await open({ initialBeat: 2 })
    await settle()
    expect(host.textContent).toContain('could not check that handle')
    expect(host.textContent).not.toContain('already taken')
    expect(button('Continue').disabled).toBe(false)
  })
  it('still stops on a handle that is taken', async () => {
    vi.useFakeTimers()
    m.check.mockResolvedValue(false)
    await open({ initialBeat: 2 })
    await settle()
    expect(host.textContent).toContain('already taken')
    expect(button('Continue').disabled).toBe(true)
  })
})
