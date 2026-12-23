// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RosterManager, type RosterRow } from './roster-manager'

const removeMember = vi.hoisted(() => vi.fn())
const getTeamHandover = vi.hoisted(() => vi.fn())
vi.mock('@/lib/spaces/roster-actions', () => ({
  removeMember, bulkRosterOp: vi.fn(), setMemberRole: vi.fn(), suspendMember: vi.fn(), reactivateMember: vi.fn(),
}))
vi.mock('@/lib/spaces/roster-handover-actions', () => ({ getTeamHandover }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

let root: Root
let host: HTMLDivElement
const ana: RosterRow = { profileId: 'ana', handle: 'ana', displayName: 'Ana', isOwner: false, avatarUrl: null, role: 'editor', status: 'active' }
const press = async (name: string) => act(async () => {
  ;[...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent)?.trim() === name)!.click()
})
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  act(() => root.render(<RosterManager spaceId="s1" rows={[ana]} />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('says what a teammate still holds, with a way to each, before removing them', async () => {
  getTeamHandover.mockResolvedValue({ data: { slug: 'studio', openTodos: 1, upcomingBookings: 2, calendarLink: true } })
  await press('Remove Ana')
  expect(getTeamHandover).toHaveBeenCalledExactlyOnceWith('s1', ['ana'])
  expect(document.body.textContent).toContain('1 open to-do will stay in their name')
  expect(document.body.textContent).toContain('2 upcoming bookings will stay booked with them')
  expect(document.querySelector('a[href="/spaces/studio/settings/todos"]')).not.toBeNull()
  expect(document.querySelector('a[href="/spaces/studio/settings/offerings?tab=bookings"]')).not.toBeNull()
  expect(document.body.textContent).toContain('private calendar link, it keeps working')
  expect(removeMember).not.toHaveBeenCalled()
})

it.each([
  ['a failed read', () => getTeamHandover.mockRejectedValue(new Error('offline'))],
  ['a missing count', () => getTeamHandover.mockResolvedValue({ data: { slug: 'studio', openTodos: null, upcomingBookings: 0, calendarLink: false } })],
])('never calls %s nothing to hand over', async (_, arrange) => {
  arrange()
  await press('Suspend Ana')
  expect(document.body.textContent).toContain('We could not count their to-dos and bookings')
  expect(document.body.textContent).not.toContain('No open to-dos')
})

it('says a removal was not confirmed when the reply is lost, and frees the controls', async () => {
  getTeamHandover.mockResolvedValue({ data: { slug: 'studio', openTodos: 0, upcomingBookings: 0, calendarLink: false } })
  removeMember.mockRejectedValue(new Error('offline'))
  await press('Remove Ana')
  expect(document.body.textContent).toContain('No open to-dos or hosted bookings to hand over')
  await press('Confirm removal')
  expect(host.querySelector('[role="alert"]')!.textContent).toContain('We could not confirm that change')
  expect(host.querySelector<HTMLButtonElement>('[aria-label="Remove Ana"]')!.disabled).toBe(false)
})
