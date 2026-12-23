// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ScannerPanel } from './scanner-panel'
import { revokeCard, switchCardBackOn } from '@/lib/devices/actions'
import type { MemberCardSummary } from '@/lib/devices/store'

// The Space's Member cards list under Counter scanners: the "Switch back on" control for a card its
// holder switched off (owner decision 6A). A component test in jsdom with the server actions mocked:
// it proves what the list offers and how it recovers, not the gate or the database.

const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('@/lib/devices/actions', () => ({ registerScanner: vi.fn(), revokeScanner: vi.fn(), revokeCard: vi.fn(), switchCardBackOn: vi.fn() }))

const base = { memberName: 'Local Member', memberHandle: 'local-member', issuedByLabel: 'Front counter', createdAt: '2026-01-01T00:00:00Z', lastUsedAt: null }
const cards: MemberCardSummary[] = [
  { ...base, id: 'live', active: true, state: 'on' },
  { ...base, id: 'paused', active: false, state: 'paused_by_member' },
  { ...base, id: 'revoked', active: false, state: 'revoked' },
  { ...base, id: 'replaced', active: false, state: 'replaced' },
]

let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
const rows = () => [...host.querySelectorAll('li')]
const button = (row: Element, name: string) => [...row.querySelectorAll('button')].find((b) => b.textContent?.includes(name))

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(switchCardBackOn).mockReset()
  vi.mocked(revokeCard).mockReset()
  refresh.mockReset()
  host = document.createElement('div')
  root = createRoot(host)
  await act(async () => root.render(<ScannerPanel spaceId="space-1" devices={[]} cards={cards} />))
})
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
})

it('offers Switch back on only for a card its holder switched off, and says why each other card is off', () => {
  const [live, paused, revoked, replaced] = rows()
  expect(button(live!, 'Revoke')).toBeTruthy()
  expect(button(live!, 'Switch back on')).toBeUndefined()
  expect(paused!.textContent).toContain('Switched off by the member')
  expect(button(paused!, 'Switch back on')).toBeTruthy()
  expect(button(paused!, 'Revoke')).toBeTruthy()
  expect(revoked!.textContent).toContain('Revoked')
  expect(revoked!.querySelector('button')).toBeNull()
  expect(replaced!.textContent).toContain('Replaced by a new card')
  expect(replaced!.querySelector('button')).toBeNull()
  expect(host.textContent).toContain('1 live')
})

it('shows the wait, sends one call for a double press, then refreshes the list', async () => {
  let finish: (v: { data: undefined }) => void = () => {}
  vi.mocked(switchCardBackOn).mockReturnValueOnce(new Promise((r) => (finish = r)))
  const on = button(rows()[1]!, 'Switch back on')!
  await act(async () => on.click())
  expect(on.disabled).toBe(true)
  expect(on.textContent).toContain('Switching on')
  expect(button(rows()[0]!, 'Revoke')!.disabled).toBe(true)
  await act(async () => on.click())
  expect(switchCardBackOn).toHaveBeenCalledTimes(1)
  expect(switchCardBackOn).toHaveBeenCalledWith('space-1', 'paused')
  await act(async () => finish({ data: undefined }))
  expect(refresh).toHaveBeenCalledOnce()
  expect(host.querySelector('[role="alert"]')).toBeNull()
})

it('shows a refusal in words and lets the staffer try again', async () => {
  vi.mocked(switchCardBackOn)
    .mockResolvedValueOnce({ error: 'Only this Space’s team can switch its cards back on.' })
    .mockRejectedValueOnce(new Error('connection lost'))
    .mockResolvedValueOnce({ data: undefined })
  const on = () => button(rows()[1]!, 'Switch back on')!
  await act(async () => on().click())
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Only this Space’s team')
  expect(refresh).not.toHaveBeenCalled()
  expect(on().disabled).toBe(false)
  await act(async () => on().click())
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Could not confirm the change. Check your connection and try again.')
  expect(on().disabled).toBe(false)
  await act(async () => on().click())
  expect(host.querySelector('[role="alert"]')).toBeNull()
  expect(refresh).toHaveBeenCalledOnce()
})

it('a revoke that loses its connection says so and leaves the button usable', async () => {
  vi.stubGlobal('confirm', () => true)
  vi.mocked(revokeCard).mockRejectedValueOnce(new Error('connection lost'))
  const revoke = button(rows()[0]!, 'Revoke')!
  await act(async () => revoke.click())
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Could not confirm the change')
  expect(revoke.disabled).toBe(false)
})

it('a team card the Space switched off under Cards says so, has no Switch back on here, and can still be revoked', async () => {
  const team: MemberCardSummary[] = [{ ...base, id: 'team-off', active: false, state: 'paused_by_space' }]
  await act(async () => root.render(<ScannerPanel spaceId="space-1" devices={[]} cards={team} />))
  const [row] = rows()
  expect(row!.textContent).toContain('Switched off under Cards')
  expect(button(row!, 'Switch back on')).toBeUndefined()
  expect(button(row!, 'Revoke')).toBeTruthy()
})
