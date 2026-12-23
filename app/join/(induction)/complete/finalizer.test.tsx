// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { sourceWithoutComments } from '@/test/source-shape'

// LIVE-4647. The last step of joining by email. A failed save sent people to the start with their photo
// gone, a dropped connection left them on "Taking you back" for good, and a handle taken in the meantime
// refused the account on a page with nowhere to choose another.

const m = vi.hoisted(() => ({ finalize: vi.fn(), upload: vi.fn(), replace: vi.fn() }))
vi.mock('../actions', () => ({ finalizePendingInduction: m.finalize, uploadPendingAvatar: m.upload }))
vi.mock('next/navigation', () => { const router = { replace: m.replace }; return { useRouter: () => router } })
const { CompleteFinalizer } = await import('./finalizer')
const { HANDLE_TAKEN, withFreeHandle } = await import('../free-handle')

const PHOTO = 'fq_pending_avatar'
beforeAll(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }) })
beforeEach(() => {
  vi.clearAllMocks()
  const kept = new Map([[PHOTO, 'data:image/png;base64,AA==']])
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, removeItem: (k: string) => kept.delete(k) })
  window.history.replaceState(null, '', '/join/complete?to=/on-air')
  m.upload.mockResolvedValue('https://img.example/me.png')
})
const mounted: (() => void)[] = []
afterEach(() => { mounted.splice(0).forEach((undo) => undo()); vi.useRealTimers(); vi.unstubAllGlobals() })
async function mount() {
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  await act(async () => { root.render(<CompleteFinalizer />) })
  mounted.push(() => { act(() => root.unmount()); node.remove() })
  return node
}
const tryAgain = (node: HTMLElement) => act(async () => { node.querySelector('button')!.click() })

describe('finishing the join', () => {
  it.each([
    ['the save fails', () => m.finalize.mockResolvedValueOnce({ ok: false, error: 'We could not read your profile just now.' })],
    ['the connection drops', () => m.finalize.mockRejectedValueOnce(new Error('Failed to fetch'))],
  ])('when %s, it offers the save again with the photo and the destination', async (_label, fail) => {
    fail()
    const node = await mount()
    expect(m.replace).not.toHaveBeenCalled()
    expect(localStorage.getItem(PHOTO)).not.toBeNull()
    m.finalize.mockResolvedValueOnce({ ok: true, target: '/on-air' })
    await tryAgain(node)
    expect(m.finalize).toHaveBeenLastCalledWith('https://img.example/me.png', '/on-air')
    expect(m.upload).toHaveBeenCalledTimes(1)
    expect(m.replace).toHaveBeenCalledWith('/on-air')
    expect(localStorage.getItem(PHOTO)).toBeNull()
  })
  it('goes back to the start only when the answers are gone', async () => {
    vi.useFakeTimers()
    m.finalize.mockResolvedValueOnce({ ok: false, startOver: true, error: 'We could not find your answers.' })
    const node = await mount()
    expect(node.querySelector('button')).toBeNull()
    act(() => { vi.advanceTimersByTime(2000) })
    expect(m.replace).toHaveBeenCalledWith('/join')
  })
})

describe('withFreeHandle', () => {
  const takenOnce = () => { let n = 0; return vi.fn(async () => { if (n++ === 0) throw new Error(HANDLE_TAKEN) }) }
  it('adds a number when the handle went to somebody else, inside the length limit', async () => {
    const write = takenOnce()
    await withFreeHandle('a'.repeat(30), write, () => 4821)
    expect(write.mock.calls.map((c) => (c as unknown[])[0])).toEqual(['a'.repeat(30), `${'a'.repeat(26)}4821`])
  })
  it('does not retry any other failure, and gives up rather than loop', async () => {
    const broken = vi.fn(async () => { throw new Error('Unauthorized') })
    await expect(withFreeHandle('maya', broken)).rejects.toThrow('Unauthorized')
    expect(broken).toHaveBeenCalledTimes(1)
    const always = vi.fn(async () => { throw new Error(HANDLE_TAKEN) })
    await expect(withFreeHandle('maya', always)).rejects.toThrow(HANDLE_TAKEN)
    expect(always).toHaveBeenCalledTimes(5)
  })
})

it('an established member without the finished flag is merged, never overwritten, and a failed read stops the save', () => {
  const src = sourceWithoutComments('app/join/(induction)/actions.ts', { imports: true })
  const fn = src.slice(src.indexOf('async function callerAlreadyOnboarded'), src.indexOf('function mergeCsv'))
  expect(fn).toContain('hasEffectivelyOnboarded({ meta: data?.meta')
  expect(fn).toMatch(/if \(error\) throw new Error/)
})
