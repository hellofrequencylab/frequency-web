// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { RoomPanel } from './room-panel'
import { roomRequest } from '@/lib/sites/room-actions'

vi.mock('@/lib/sites/room-actions', () => ({ roomRequest: vi.fn() }))
const id = '10d9a776-d124-4ef6-8483-438b5919ac78'
const day = '2027-01-08'
const testRoom = {
  id, name: 'Room A', mode: 'review' as const, times: [540,600], main: true, before: 0,
  after: 0, rate: 6000, memberRate: 3000, hours: null, member: false, price: 6000, revision: 2,
}
let root: Root
let node: HTMLDivElement
let manager = false
let held = false
const request = vi.mocked(roomRequest)

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  held = false
  manager = false
  request.mockReset()
  request.mockImplementation(async raw => {
    const { op } = raw as { op: string }
    if (op === 'list') return { data: { day, today: day, rooms: [{ ...testRoom, times: held ? [600] : testRoom.times }] } }
    if (op === 'agenda') return { data: { manager, items: held ? [{
      id: 'test', status: 'requested' as const, starts: day + 'T17:00:00Z', ends: day + 'T18:00:00Z',
      name: 'Room A', expires: day + 'T15:00:00Z', price: 6000, member: false, own: true, guest: null,
    }] : [] } }
    held = op === 'book'
    return { data: { ok: true as const, status: held ? 'requested' as const : 'confirmed' as const, expires: held ? day + 'T15:00:00Z' : null } }
  })
})
afterEach(async () => {
  await act(async () => root.unmount())
  node.remove()
  vi.unstubAllGlobals()
})
const button = (text: string) => Array.from(node.querySelectorAll('button')).find(b => b.textContent === text)
const click = async (name: string) => { await act(async () => button(name)!.click()) }

describe('room calendar', () => {
  it('only requests public availability and preserves selection through sign-in', async () => {
    await act(async () => root.render(<RoomPanel origin="https://example.com" />))
    await click('9:00 am')
    const link = node.querySelector('a[href*="minute="]') as HTMLAnchorElement
    expect(new URL(link.href).searchParams.get('minute')).toBe('540')
    expect(new URL(link.href).searchParams.get('room')).toBe(id)
    expect(button('Hold this time')).toBeUndefined()
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][1]).toBe(true)
  })
  it('requires an explicit action, refreshes occupied times and separates staff controls', async () => {
    await act(async () => root.render(<RoomPanel initial={{ day, room: id, duration: 60, minute: 540 }} />))
    expect(held).toBe(false)
    await click('Hold this time')
    expect(request).toHaveBeenCalledWith({ op: 'book', day, room: id, duration: 60, minute: 540, price: 6000, revision: 2 })
    expect(button('9:00 am')).toBeUndefined()
    expect(button('Confirm')).toBeUndefined()
    expect(node.textContent).toContain('Time held')
    await click('Cancel')
    await click('Yes, release time')
    expect(button('9:00 am')).toBeDefined()
  })
  it('allows managers to review a held request', async () => {
    manager = held = true
    await act(async () => root.render(<RoomPanel />))
    expect(node.textContent).toContain('Staff tools')
    await click('Confirm')
    expect(request).toHaveBeenCalledWith({ op: 'approve', id: 'test' })
    expect(node.textContent).toContain('Reservation confirmed.')
  })
})
