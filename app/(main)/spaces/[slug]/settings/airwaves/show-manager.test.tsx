// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, expect, it, vi } from 'vitest'
import type { Recording, Show } from '@/lib/airwaves/types'

// The show manager runs against the real action; the session, the stored recording and the gated save are stand-ins.
const m = vi.hoisted(() => ({ caller: vi.fn(), update: vi.fn(), get: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: m.caller }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: vi.fn() }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: vi.fn() }))
vi.mock('@/lib/airwaves/recordings', () => ({ getRecordingById: m.get, updateRecording: m.update, deleteRecording: vi.fn() }))
vi.mock('@/lib/airwaves/shows', () => ({ createShow: vi.fn(), updateShow: vi.fn(), deleteShow: vi.fn() }))
vi.mock('@/lib/library/store', () => ({ searchSpaceLibraryImages: vi.fn() }))
import { ShowManager } from './show-manager'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const shows = [{ id: 'pod', slug: 'pod', title: 'Studio', status: 'published', feedVisibility: 'public' } as Show]
const recordings = [0, 2, 3].map((order) => ({
  id: 'track' + order, title: 'Track ' + order, sortOrder: order, showId: order === 3 ? null : 'pod',
  visibility: 'space', price: { mode: 'free' }, mediaKind: 'audio',
} as Recording))

beforeEach(() => {
  vi.clearAllMocks()
  m.caller.mockResolvedValue({ id: 'editor' })
  const stored = new Map(recordings.map(recording => [recording.id, recording]))
  m.update.mockImplementation(async (_who, id, fields) => {
    const value = { ...stored.get(id), ...fields }
    stored.set(id, value)
    return { ok: true, value }
  })
})

async function manage(check: (host: HTMLElement) => Promise<void>) {
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<ShowManager slug="studio" shows={shows} recordings={recordings}
      coverUrlByShowId={{}} feedBaseUrl="https://example.test/studio" />))
    await act(async () => Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Manage episodes')!.click())
    await check(host)
  } finally {
    await act(async () => root.unmount())
  }
}

const add = (host: HTMLElement) => act(async () => Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Add')!.click())
it('appends after an order gap with one combined write and can move the new episode', async () => {
  await manage(async host => {
    await add(host)
    expect(m.update).toHaveBeenCalledTimes(1)
    expect(m.update).toHaveBeenCalledWith('editor', 'track3', { showId: 'pod', sortOrder: 3 })
    const order = () => Array.from(host.querySelectorAll('button[aria-label^="Remove Track"]'), b => b.getAttribute('aria-label')?.split(' ')[2])
    expect(order()).toEqual(['0', '2', '3'])
    await act(async () => host.querySelectorAll<HTMLButtonElement>('button[aria-label="Move up"]')[2]!.click())
    expect(order()).toEqual(['0', '3', '2'])
    expect(m.update).toHaveBeenLastCalledWith('editor', 'track3', { sortOrder: 1 })
  })
})
it('leaves the recording available and displays a rejected assignment', async () => {
  await manage(async host => {
    m.update.mockResolvedValueOnce({ ok: false, error: 'Check permissions' })
    await add(host)
    expect(host.textContent).toContain('Check permissions')
    expect(host.querySelectorAll('button[aria-label^="Remove Track"]')).toHaveLength(2)
  })
})
