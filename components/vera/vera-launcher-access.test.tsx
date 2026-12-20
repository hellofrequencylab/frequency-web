// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminShell } from '@/components/frequency/admin/admin-shell'
import { VeraLauncher } from './vera-launcher'

vi.mock('next/navigation', () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/components/frequency/admin/console-slide', () => ({ ConsoleSlide: ({ children }: { children: ReactNode }) => children }))
vi.mock('@/components/frequency/admin/admin-nav', () => ({
  AdminCrumb: () => null, AdminNav: () => null, AdminNavList: () => null, AdminPhoneBar: () => null, AdminPhoneStrip: () => null, AdminTopMenu: () => null,
}))
vi.mock('@/components/messages/dock-chat', () => ({
  prefetchDockSummary: async () => {},
  DockChat: ({ onAskVera }: { onAskVera: () => void }) => <button onClick={onAskVera}>Ask from Messages</button>,
}))
vi.mock('@/components/support/support-conversations-panel', () => ({ SupportConversationsPanel: () => null }))
vi.mock('@/components/support/support-launcher', () => ({ openSupport: vi.fn() }))
vi.mock('@/components/upsell/upsell-tease', () => ({ UpsellTease: () => null }))
vi.mock('@/app/(main)/messages/popover-actions', () => ({ getMessagesUnreadCount: async () => 0 }))
vi.mock('@/app/onboarding/vera-actions', () => ({
  conciergeTurn: vi.fn(), confirmProposal: vi.fn(), rateVeraReply: vi.fn(),
}))
vi.mock('@/components/frequency/admin/console-launch', () => ({ ConsoleLaunch: () => null }))

const scroll = vi.fn()
let root: Root
const find = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!
const input = () => document.querySelector<HTMLInputElement>('[aria-label="Message Vera"]')!
const ask = () => act(async () => { window.dispatchEvent(new Event('open-vera')) })
const click = (selector: string) => act(async () => { find(selector).click() })
const type = (value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value)
  input().dispatchEvent(new Event('input', { bubbles: true }))
})
const mount = async (path = '/spaces/network/manage', profile: string | null = 'ann') => {
  history.replaceState({}, '', path)
  await act(async () => {
    root.render(<>
      <AdminShell withinMain={!!profile} homeHref="/admin" crumbRoot="Studio" navLabel="Console"
        space={{ name: 'Studio', role: 'Owner', avatarUrl: null, switchTo: [] }} items={[]}
        search={{ href: '/search', label: 'Search' }} alerts={{ href: '/alerts', unread: 0 }}
        me={{ name: profile ?? 'Test', avatarUrl: null, href: '/profile' }}><h1>Console</h1></AdminShell>
      {profile && <VeraLauncher key={profile} />}
    </>)
  })
}
const returned = {
  t: 'final', stage: 'chat', message: 'Check your hours', done: false, suggestions: [],
  proposals: [{ tool: 'set_booking_hours', args: { space: 'network' }, label: 'Set Monday?' }],
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(url === '/api/vera/turn' ? JSON.stringify(returned) + '\n' : '[]')))
  if (!Element.prototype.scrollTo) Object.defineProperty(Element.prototype, 'scrollTo', { configurable: true, value: scroll })
  root = createRoot(document.body.appendChild(document.createElement('div')))
})
afterEach(() => {
  act(() => root.unmount())
  document.body.replaceChildren()
  if (Element.prototype.scrollTo === scroll) Reflect.deleteProperty(Element.prototype, 'scrollTo')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  localStorage.clear()
  history.replaceState({}, '', '/')
})

describe('the signed-in Vera dock', () => {
  it('opens from the console, returns keyboard focus on Escape and discards a closed session', async () => {
    vi.useFakeTimers()
    await mount()
    const opener = [...document.querySelectorAll<HTMLButtonElement>('.ad-top button')].find(b => b.textContent === 'Ask Vera')!
    expect(opener).toBeDefined()
    expect(find('[data-visual-mask="dock-chat-tab"]')).toBeNull()
    opener.focus()
    await act(async () => { opener.click() })
    await type('one question')
    input().focus()
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(document.activeElement).toBe(opener)
    await act(async () => { vi.advanceTimersByTime(500) })
    expect(input()).toBeNull()
    await act(async () => { opener.click() })
    expect(input().value).toBe('')
  })

  it('preserves the question and reply across Messages and Help, with no extra model call or stored words', async () => {
    await mount()
    await ask()
    await type('Review Monday')
    await click('[aria-label="Send"]')
    await type('And what about Tuesday?')
    await click('[data-mode="messages"]')
    expect(input()?.closest('[style*="display: none"]')).toBeTruthy()
    await act(async () => { [...document.querySelectorAll('button')].find(b => b.textContent === 'Ask from Messages')!.click() })
    await click('[data-mode="support"]')
    await click('[data-mode="vera"]')
    expect(input().value).toBe('And what about Tuesday?')
    expect(find('[role="log"]').textContent).toContain('Check your hours')
    expect(fetch).toHaveBeenCalledTimes(2) // one turn, one help index
    expect(JSON.stringify(localStorage)).not.toMatch(/Monday|Tuesday/)
  })

  it('discards even a hidden conversation when leaving a Space named network, and on account switch', async () => {
    await mount()
    await ask()
    await type('Review Monday')
    await click('[aria-label="Send"]')
    expect(document.body.textContent).toContain('Set these hours')
    await type('Tuesday')
    await click('[data-mode="messages"]')
    await mount('/feed')
    await ask()
    expect(input().value).toBe('')
    expect(document.body.textContent).not.toMatch(/Check your hours|Set these hours/)
    await type('private')
    await mount('/feed', 'bea')
    await ask()
    expect(input().value).toBe('')
  })

  it('keeps the current question inside one Space, never on the network view', async () => {
    await mount()
    await ask()
    await type('my private question')
    await mount('/spaces/network/settings')
    expect(input().value).toBe('my private question')
    await mount('/feed')
    expect(input().value).toBe('')
  })

  it('does not show a dead launcher on a standalone console', async () => {
    await mount('/admin', null)
    expect(find('.ad-top')).toBeTruthy()
    expect(find('.ad-top').textContent).not.toContain('Ask Vera')
  })

  it('can open even when the browser disables local storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Disabled', 'SecurityError') })
    await mount()
    await ask()
    expect(input()).toBeTruthy()
  })
})
