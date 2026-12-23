// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MembershipTable } from '@/components/frequency/admin/pages/memberships/membership-table'
import { RosterManager, type RosterRow } from './roster-manager'

const bulkRosterOp = vi.hoisted(() => vi.fn())
vi.mock('@/lib/spaces/roster-actions', () => ({
  bulkRosterOp, setMemberRole: vi.fn(), removeMember: vi.fn(), suspendMember: vi.fn(), reactivateMember: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

let root: Root
let host: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})
function search(text: string) {
  const field = host.querySelector('input[type="search"]')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('limits bulk changes to the visible staff and excludes the owner', async () => {
  const staff: RosterRow[] = ['Maya', 'Ana', 'Omar'].map((name, i) => ({
    profileId: name, handle: name.toLowerCase(), displayName: name, isOwner: !i,
    avatarUrl: null, role: i === 1 ? 'editor' : 'admin', status: 'active',
  }))
  bulkRosterOp.mockResolvedValue({ data: { changed: 1, skipped: 0 } })
  act(() => root.render(<RosterManager rows={staff} spaceId="studio" />))
  expect(host.textContent).toContain('Owners and Admins can invite people')
  expect(host.textContent).not.toContain('Moderators can invite')
  act(() => host.querySelector<HTMLInputElement>('[aria-label="Select all members"]')!.click())
  expect(host.textContent).toContain('2 selected')
  search(' @ana ')
  expect(host.textContent).not.toContain(' selected')
  expect(host.textContent).not.toContain('Omar')
  search('EDITOR')
  act(() => host.querySelector<HTMLInputElement>('[aria-label="Select matching members"]')!.click())
  await act(async () => {
    Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Set role')!.click()
  })
  expect(bulkRosterOp).toHaveBeenCalledWith('studio', ['Ana'], { kind: 'role', role: 'editor' })
  search('not here')
  expect(host.textContent).toContain('No teammates match')
})

it('combines plan, name and payment status filters and resets an empty search', () => {
  const rows = [
    { name: 'Maya', plan: 'Studio', status: 'active' },
    { name: 'Ana', plan: 'Studio', status: 'past_due' },
    { name: 'Omar', plan: 'Weekend', status: 'waitlist' },
  ] as const
  act(() => root.render(<MembershipTable rows={rows.map(r => ({
    ...r, row: <tr key={r.name}><td>{r.name}</td></tr>,
  }))} />))
  search(' StuDio ')
  expect(host.querySelectorAll('tbody tr')).toHaveLength(2)
  const filter = host.querySelector('select')!
  act(() => {
    filter.value = 'past_due'
    filter.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(host.querySelector('tbody')?.textContent).toBe('Ana')
  search('Maya')
  expect(host.textContent).toContain('No members match')
  act(() => host.querySelector('button')!.click())
  expect(host.querySelectorAll('tbody tr')).toHaveLength(3)
  search('omar')
  expect(host.querySelector('tbody')?.textContent).toBe('Omar')
})
