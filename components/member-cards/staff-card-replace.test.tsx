// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { StaffCardReplaceBox } from './staff-card-replace'
import { findConsoleMembers } from '@/lib/devices/tag-actions'
import { readMemberCardsForStaff, replaceMemberCard } from '@/lib/member-cards/staff-actions'

// The staff console's "Replace a lost card" box: what it shows while it waits, when nothing matches,
// when the gate says no, and after a lost connection. A component test in jsdom with the staff actions
// mocked; the gate itself is lib/member-cards/staff-gate.test.ts and the database is
// test/local-db/card_lifecycle.py.

vi.mock('@/lib/devices/tag-actions', () => ({ findConsoleMembers: vi.fn() }))
vi.mock('@/lib/member-cards/staff-actions', () => ({ readMemberCardsForStaff: vi.fn(), replaceMemberCard: vi.fn() }))

const LOST = { id: 'lost', label: 'No. 0007', scope: 'Member card', on: false, written: true, replaced: false }
const NEW = { id: 'new', label: 'No. 0042', scope: 'Member card', on: true, written: true, replaced: false }

let host: HTMLDivElement
let root: ReturnType<typeof createRoot>

async function type(text: string) {
  const input = host.querySelector('input[type="search"]') as HTMLInputElement
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    set.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => { await vi.advanceTimersByTimeAsync(300) })
}
const press = async (el: Element) => act(async () => (el as HTMLElement).click())
const buttonNamed = (name: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(name))

beforeEach(async () => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(findConsoleMembers).mockReset().mockResolvedValue({ data: [{ name: 'Local Member', handle: 'local-member' }] } as never)
  vi.mocked(readMemberCardsForStaff).mockReset()
  vi.mocked(replaceMemberCard).mockReset()
  host = document.createElement('div')
  root = createRoot(host)
  await act(async () => root.render(<StaffCardReplaceBox />))
})
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('says so when no member matches, and when the search itself fails', async () => {
  vi.mocked(findConsoleMembers).mockResolvedValueOnce({ data: [] } as never)
  await type('nobody')
  expect(host.textContent).toContain('No member matches that.')
  vi.mocked(findConsoleMembers).mockRejectedValueOnce(new Error('connection lost'))
  await type('nobody else')
  expect(host.textContent).toContain('Could not search. Check your connection and try again.')
  expect(host.textContent).not.toContain('No member matches that.')
})

it('shows the wait while a member’s cards load, then the member with no cards', async () => {
  let finish: (v: unknown) => void = () => {}
  vi.mocked(readMemberCardsForStaff).mockReturnValueOnce(new Promise((r) => (finish = r)) as never)
  await type('local')
  await press(buttonNamed('Local Member')!)
  expect(host.textContent).toContain('Loading their cards')
  await act(async () => finish({ data: { name: 'Local Member', handle: 'local-member', cards: [] } }))
  expect(host.textContent).not.toContain('Loading their cards')
  expect(host.textContent).toContain('Local Member has no cards yet.')
})

it('shows the gate’s refusal in words', async () => {
  vi.mocked(readMemberCardsForStaff).mockResolvedValueOnce({ error: 'Only Frequency staff can replace cards.' })
  await type('local')
  await press(buttonNamed('Local Member')!)
  expect(host.querySelector('[role="status"]')?.textContent).toBe('Only Frequency staff can replace cards.')
  expect(host.querySelector('fieldset')).toBeNull()
})

it('after a lost connection mid-replacement, keeps the choice and lets staff press again', async () => {
  vi.mocked(readMemberCardsForStaff).mockResolvedValue({ data: { name: 'Local Member', handle: 'local-member', cards: [NEW, LOST] } })
  vi.mocked(replaceMemberCard).mockRejectedValueOnce(new Error('connection lost')).mockResolvedValueOnce({ data: { name: 'Local Member' } })
  await type('local')
  await press(buttonNamed('Local Member')!)
  await press(host.querySelector('input[name="lost-card"][value="lost"]')!)
  await press(host.querySelector('input[name="new-card"][value="new"]')!)
  await press(buttonNamed('Replace lost card')!)
  expect(host.querySelector('[role="status"]')?.textContent).toContain('Could not confirm the replacement')
  expect(buttonNamed('Replace lost card')!.disabled).toBe(false)
  await press(buttonNamed('Replace lost card')!)
  expect(replaceMemberCard).toHaveBeenCalledTimes(2)
  expect(replaceMemberCard).toHaveBeenLastCalledWith('local-member', 'lost', 'new')
  expect(host.querySelector('[role="status"]')?.textContent).toContain('Done.')
})
