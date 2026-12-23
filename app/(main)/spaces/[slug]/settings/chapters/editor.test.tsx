// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ decide: vi.fn(async () => ({ data: undefined })), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: m.refresh }) }))
vi.mock('@/lib/collective/network-tools-actions', () => ({ approveNetworkEvent: m.decide, setCentralAdmin: vi.fn(), setChapterLeader: vi.fn() }))
import { ChaptersEditor } from './editor'
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

it('turns a recent decision around with one press', async () => {
  const event = { id: 'e', slug: 'picnic', title: 'Picnic', starts_at: '2099-01-01T10:00:00Z', chapterId: 'lake', chapterName: 'Lake', when: 'Jan 1' }
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => root.render(<ChaptersEditor parentId="net" isOwner centralAdminLimit={10} siteRecords={{}} area={{ chapters: [], centralAdmins: [], people: [], pending: [],
    decided: [{ ...event, decision: 'declined', decidedAt: '2098-01-01' }, { ...event, id: 'f', title: 'Swim', decision: 'approved', decidedAt: '2097-01-01' }] }} />))
  const press = (label: string) => act(async () => { host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click() })
  await press('Approve Picnic instead')
  expect(m.decide).toHaveBeenLastCalledWith('net', 'lake', 'e', 'approved')
  expect(host.querySelector('[role=status]')?.textContent).toBe('Picnic is on the network calendar.')
  await press('Decline Swim instead')
  expect(m.decide).toHaveBeenLastCalledWith('net', 'lake', 'f', 'declined')
  expect(m.refresh).toHaveBeenCalledTimes(2)
  await act(async () => root.unmount())
})
