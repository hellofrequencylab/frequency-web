// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { MyCardsList } from './my-cards-list'
import { setMyCardOn, setSpaceCardOn } from '@/lib/member-cards/actions'

const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('@/lib/member-cards/actions', () => ({ setMyCardOn: vi.fn(), setSpaceCardOn: vi.fn() }))

it('restores a personal card after an interrupted switch and lets the member retry', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const card = { id: 'card', cardNumber: 5, active: true, edition: 'crew' as const, spaceName: null, createdAt: '2026-01-01', lastUsedAt: null, spaceIssued: false, replaced: false, pausedByHolder: false }
  try {
    vi.mocked(setMyCardOn).mockRejectedValueOnce(new Error('connection lost')).mockResolvedValueOnce({ data: undefined })
    await act(async () => root.render(<MyCardsList cards={[card]} />))
    const toggle = host.querySelector('button')!
    await act(async () => toggle.click())
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Could not confirm')
    expect(refresh).not.toHaveBeenCalled()
    await act(async () => toggle.click())
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(setMyCardOn).toHaveBeenLastCalledWith('card', false)
    expect(setSpaceCardOn).not.toHaveBeenCalled()
    expect(refresh).toHaveBeenCalledOnce()
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('shows a replaced card with no switch, and warns before a Space-issued card is switched off', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const base = { cardNumber: 5, edition: 'crew' as const, createdAt: '2026-01-01', lastUsedAt: null }
  const cards = [
    { ...base, id: 'old', active: false, spaceName: null, spaceIssued: false, replaced: true, pausedByHolder: false },
    { ...base, id: 'studio', active: true, spaceName: 'Sample Studio', spaceIssued: true, replaced: false, pausedByHolder: false },
    { ...base, id: 'studio-off', active: false, spaceName: 'Sample Studio', spaceIssued: true, replaced: false, pausedByHolder: false },
  ]
  try {
    await act(async () => root.render(<MyCardsList cards={cards} />))
    const rows = [...host.querySelectorAll('li')]
    expect(rows[0]!.querySelector('button')).toBeNull()
    expect(rows[0]!.textContent).toContain('A new card took its place. This one stays off.')
    expect(rows[1]!.textContent).toContain('Only Sample Studio can switch it back on.')
    expect(rows[1]!.querySelector('button')!.disabled).toBe(false)
    expect(rows[2]!.querySelector('button')!.disabled).toBe(true)
    // The Space's own list (spaceId given) keeps both switches live.
    await act(async () => root.render(<MyCardsList cards={cards.slice(1)} spaceId="space-1" />))
    expect([...host.querySelectorAll('button')].map((b) => b.disabled)).toEqual([false, false])
    expect(host.textContent).not.toContain('can switch it back on')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('tells the member who paused a Space-issued card how to get it back, and keeps its switch locked', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const base = { cardNumber: 5, edition: 'crew' as const, createdAt: '2026-01-01', lastUsedAt: null, spaceName: 'Sample Studio', spaceIssued: true, replaced: false }
  try {
    await act(async () => root.render(<MyCardsList cards={[{ ...base, id: 'paused', active: false, pausedByHolder: true }, { ...base, id: 'off', active: false, pausedByHolder: false }]} />))
    const rows = [...host.querySelectorAll('li')]
    expect(rows[0]!.textContent).toContain('You switched this card off. Ask Sample Studio to switch it back on.')
    expect(rows[0]!.querySelector('button')!.disabled).toBe(true)
    expect(rows[1]!.textContent).not.toContain('You switched this card off')
    expect(rows[1]!.textContent).toContain('Only Sample Studio can switch it back on.')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('shows the cap refusal when a card is switched on past the limit, and flips the switch back', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const card = { id: 'card', cardNumber: 5, active: false, edition: 'crew' as const, spaceName: null, createdAt: '2026-01-01', lastUsedAt: null, spaceIssued: false, replaced: false, pausedByHolder: true }
  try {
    vi.mocked(setMyCardOn).mockResolvedValueOnce({ error: 'You already have 5 cards switched on. Switch one off first.' })
    await act(async () => root.render(<MyCardsList cards={[card]} />))
    const toggle = host.querySelector('button')!
    await act(async () => toggle.click())
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Switch one off first')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('in the Space’s own list a revoked team card has no switch and says it stays off, and a paused one keeps its switch', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const base = { cardNumber: 5, edition: 'crew' as const, createdAt: '2026-01-01', lastUsedAt: null, spaceName: 'Sample Studio', spaceIssued: true, replaced: false, pausedByHolder: false }
  const cards = [
    { ...base, id: 'paused', active: false, revokedBySpace: false },
    { ...base, id: 'revoked', active: false, revokedBySpace: true },
  ]
  try {
    await act(async () => root.render(<MyCardsList cards={cards} spaceId="space-1" />))
    const rows = [...host.querySelectorAll('li')]
    expect(rows[0]!.querySelector('button')!.disabled).toBe(false)
    expect(rows[0]!.textContent).toContain('· off')
    expect(rows[1]!.querySelector('button')).toBeNull()
    expect(rows[1]!.textContent).toContain('· revoked')
    expect(rows[1]!.textContent).toContain('Revoked under Counter scanners. This card stays off.')
    // The server's own refusal still shows if a stale page presses the switch on a card revoked since.
    vi.mocked(setSpaceCardOn).mockResolvedValueOnce({ error: 'That card was revoked, so it stays off.' })
    await act(async () => rows[0]!.querySelector('button')!.click())
    expect(rows[0]!.querySelector('[role="alert"]')?.textContent).toBe('That card was revoked, so it stays off.')
    expect(rows[0]!.querySelector('button')!.getAttribute('aria-checked')).toBe('false')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
