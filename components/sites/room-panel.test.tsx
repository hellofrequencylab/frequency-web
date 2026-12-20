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
  after: 0, rate: 6000, memberRate: 3000, hours: Array.from({length:7}, (): [number,number] => [480,1080]), member: false, price: 6000, revision: 2,
}
let root: Root
let node: HTMLDivElement
let manager = false
let held = false
const request = vi.mocked(roomRequest)

beforeEach(() => {
  window.history.replaceState(null,'',window.location.pathname)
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
async function navigate(page: string) {
  await act(async () => {
    window.history.replaceState(null, '', '#' + page)
    window.dispatchEvent(new Event('hashchange'))
  })
}
const button = (text: string) => Array.from(node.querySelectorAll('button')).find(b => b.textContent === text)
const click = async (name: string) => { await act(async () => button(name)!.click()) }

describe('room calendar', () => {
  it('does not show generated times without room hours or expose a permanently closed room', async () => {
    request.mockResolvedValueOnce({data:{day,today:day,rooms:[{...testRoom,hours:null},{...testRoom,id:'closed',mode:'closed',name:'Occupied room'}]}})
    await act(async () => root.render(<RoomPanel origin="https://example.com" contact="/collective" />))
    expect(button('9:00 am')).toBeUndefined()
    expect(node.textContent).not.toContain('Occupied room')
    expect(node.querySelector('a[href="/collective"]')).toBeTruthy()
  })
  it('lets an individual set hours without gaining staff access',async()=>{
    request.mockResolvedValueOnce({data:{day,today:day,rooms:[testRoom]}})
    request.mockResolvedValueOnce({data:{manager:false,items:[],personal:{sessions:[],revision:0,hours:null,away:[]}}})
    await act(async()=>root.render(<RoomPanel/>))
    expect(node.textContent).toContain('My schedule')
    await navigate('hours')
    expect(node.textContent).toContain('My working hours')
    await navigate('connections')
    expect(node.textContent).toContain('Connect personal calendars')
    expect(node.textContent).not.toContain('Save service settings')
  })
  it('does not grant a role from a URL or from a service list without management rights', async () => {
    await navigate('services')
    request.mockResolvedValueOnce({ data:{ day,today:day, rooms:[testRoom] } })
    request.mockResolvedValueOnce({ data:{ manager:false,items:[], personal:{
      practitioner:true, revision:0,hours:null,away:[],sessions:[],services:[],practitioners:[],
    } } })
    await act(async()=>root.render(<RoomPanel />))
    expect(node.querySelector('a[href="#services"]')).toBeNull()
    expect(node.querySelector('[aria-current="page"]')?.textContent).toBe('My schedule')
    await navigate('rooms')
    expect(node.textContent).not.toContain('Staff tools')
  })
  it('keeps application controls off public pages even when the hash names a private view',async()=>{
    await navigate('requests')
    await act(async()=>root.render(<RoomPanel origin="https://example.com" />))
    expect(node.querySelector('nav')).toBeNull()
    expect(node.textContent).not.toContain('Awaiting review')
    expect(request.mock.calls.map(a=>a[1])).toEqual([true])
  })
  it('separates staff review, settings and admin assignments',async()=>{
    manager=true
    await act(async()=>root.render(<RoomPanel/>))
    expect(node.querySelector('a[href="#services"]')).toBeNull()
    await navigate('rooms')
    expect(node.textContent).toContain('Block a date')
    expect(node.textContent).not.toContain('Apply rate')
    await navigate('rates')
    expect(node.textContent).toContain('Apply rate')
    expect(node.textContent).not.toContain('Block a date')
  })
  it('allows service setup only for a manager with the service capability',async()=>{
    await navigate('services')
    request.mockResolvedValueOnce({ data:{day,today:day, rooms:[testRoom]} })
    request.mockResolvedValueOnce({ data:{manager:true,items:[],personal:{
      practitioner:false,revision:0,hours:null,away:[],sessions:[],services:[],practitioners:[],
    }} })
    await act(async()=>root.render(<RoomPanel/>))
    expect(node.querySelector('a[href="#services"]')?.hasAttribute('aria-current')).toBe(true)
    expect(node.textContent).toContain('Rooms and practitioners')
    expect(node.textContent).not.toContain('Connect personal calendars')
  })
  it('opens personal sessions after sign-in and keeps them off public pages', async () => {
    await act(async () => root.render(<RoomPanel firstView="reservations" appointments={<div>Private appointments</div>} />))
    expect(node.textContent).toContain('Private appointments')
    await act(async () => root.render(<RoomPanel origin="https://example.org" firstView="reservations" appointments={<div>Private appointments</div>} />))
    expect(node.textContent).not.toContain('Private appointments')
    expect(node.querySelector('a[href*="view=reservations"]')).toBeTruthy()
  })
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
    await navigate('reservations')
    await click('Release hold')
    await click('Yes, release time')
    await navigate('rent')
    expect(button('9:00 am')).toBeDefined()
  })
  it('allows managers to review a held request', async () => {
    manager = held = true
    await act(async () => root.render(<RoomPanel />))
    expect(node.textContent).toContain('Staff · Private')
    await click('Confirm')
    expect(request).toHaveBeenCalledWith({ op: 'approve', id: 'test' })
    expect(node.textContent).toContain('Reservation confirmed.')
  })
})
