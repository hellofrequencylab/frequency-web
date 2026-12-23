// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BookingPicker } from './booking-picker'

const action = vi.hoisted(() => ({
  createBooking: vi.fn(), createGuestBookingAction: vi.fn(), rescheduleBooking: vi.fn(),
  listOpenSlotsForService: vi.fn(), listGuestOpenSlotsAction: vi.fn(), startServiceDeposit: vi.fn(),
}))
vi.mock('@/lib/spaces/booking-actions', () => action)
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/components/billing/checkout-panel', () => ({ default: () => null }))
vi.mock('@/lib/billing/stripe-browser', () => ({ warmStripeBrowser: vi.fn() }))
vi.mock('@/app/(main)/marketplace/commerce-actions', () => ({ settleCommerceOrderAction: vi.fn() }))

let root: Root
let host: HTMLDivElement
const stale = { startsAt: '2034-04-01T10:00:00.000Z', slotMinutes: 60 }
const fresh = { startsAt: '2034-04-02T10:00:00.000Z', slotMinutes: 60 }
const conflict = { error: 'That time was just taken. Pick another.' }

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('requestAnimationFrame', () => 0)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})
async function render(guest = false) {
  await act(async () => root.render(
    <BookingPicker spaceId="sp" serviceTypeId="consult" hostId="rep" slots={[stale]}
      initialStartsAt={stale.startsAt} spaceTimezone="UTC" guest={guest ? { slug: 'coast' } : null} />,
  ))
}
function enter(query: string, value: string) {
  const input = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(query)!
  const prototype = input instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
  act(() => {
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function click(label: string) {
  const button = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes(label))!
  await act(async () => button.click())
}

it('rechecks the same host after a concurrent booking and preserves the note on a replacement time', async () => {
  action.createBooking.mockResolvedValue(conflict)
  action.listOpenSlotsForService.mockResolvedValue([stale, fresh])
  await render()
  enter('textarea', 'Please meet me at the door.')
  await click('Confirm booking')
  expect(action.listOpenSlotsForService).toHaveBeenCalledWith('sp', 'consult', 'rep')
  expect(host.textContent).toContain(conflict.error)
  expect(host.querySelectorAll('[data-booking-slot]')).toHaveLength(1)
  await act(async () => host.querySelector<HTMLButtonElement>('[data-booking-slot]')!.click())
  expect(host.querySelector('textarea')?.value).toBe('Please meet me at the door.')
  await click('Confirm booking')
  expect(action.createBooking.mock.calls[1][1]).toBe(fresh.startsAt)
})

it('offers a read-only retry when loading alternatives fails, with no second booking', async () => {
  action.createBooking.mockResolvedValue(conflict)
  action.listOpenSlotsForService.mockRejectedValueOnce(new Error()).mockResolvedValueOnce([fresh])
  await render()
  await click('Confirm booking')
  expect(host.textContent).toContain('could not refresh')
  await click('Refresh times')
  expect(action.createBooking).toHaveBeenCalledTimes(1)
  expect(host.querySelectorAll('[data-booking-slot]')).toHaveLength(1)
})

it('rechecks public guest holds by slug without a member request', async () => {
  action.createGuestBookingAction.mockResolvedValue(conflict)
  action.listGuestOpenSlotsAction.mockResolvedValue([fresh])
  await render(true)
  enter('input[autocomplete="name"]', 'Taylor')
  enter('input[type="email"]', 'example@example.org')
  await click('Confirm booking')
  expect(action.listGuestOpenSlotsAction).toHaveBeenCalledWith('coast', 'consult', 'rep')
  expect(action.listOpenSlotsForService).not.toHaveBeenCalled()
  await act(async () => host.querySelector<HTMLButtonElement>('[data-booking-slot]')!.click())
  expect(host.querySelector<HTMLInputElement>('input[type="email"]')?.value).toBe('example@example.org')
})

it('keeps the selected host, time zone and answers on the deposit hold after a collision', async () => {
  action.startServiceDeposit.mockResolvedValue(conflict)
  action.listOpenSlotsForService.mockResolvedValue([fresh])
  await act(async () => root.render(
    <BookingPicker spaceId="sp" serviceTypeId="consult" hostId="rep" slots={[stale]}
      initialStartsAt={stale.startsAt} spaceTimezone="UTC" depositProductId="sample-product"
      questions={[{id: 'topic', label: 'Topic', type: 'short', required: true}]} />,
  ))
  enter('textarea', 'Please use the side door.')
  enter('#bq-topic', 'Planning')
  await click('Confirm booking')
  expect(action.startServiceDeposit).toHaveBeenCalledWith('sp', 'consult', stale.startsAt, {
    note: 'Please use the side door.', answers: {topic: 'Planning'}, hostId: 'rep', bookerTimeZone: expect.any(String),
  })
  expect(action.listOpenSlotsForService).toHaveBeenCalledWith('sp', 'consult', 'rep')
  await act(async () => host.querySelector<HTMLButtonElement>('[data-booking-slot]')!.click())
  expect(host.querySelector<HTMLInputElement>('#bq-topic')?.value).toBe('Planning')
  expect(host.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('Please use the side door.')
  expect(action.createBooking).not.toHaveBeenCalled()
})

it('links only a deliberately chosen attendance record and preserves the choice after a collision', async () => {
  const eventId = '00000000-0000-4000-8000-000000000101'
  action.createBooking.mockResolvedValueOnce(conflict).mockResolvedValueOnce({ data: undefined })
  action.listOpenSlotsForService.mockResolvedValueOnce([fresh])
  await act(async () => root.render(
    <BookingPicker spaceId="sp" slots={[stale]} initialStartsAt={stale.startsAt} spaceTimezone="UTC"
      visits={[{ eventId, label: 'Sample Open Studio' }]} />,
  ))
  const select = () => host.querySelector<HTMLSelectElement>('[data-booking-visit]')!
  expect(select()?.value).toBe('')
  act(() => {
    select().value = eventId
    select().dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(action.createBooking).not.toHaveBeenCalled()
  await click('Confirm booking')
  expect(action.createBooking.mock.calls[0][7]).toBe(eventId)
  await act(async () => host.querySelector<HTMLButtonElement>('[data-booking-slot]')!.click())
  expect(select().value).toBe(eventId)
  await click('Confirm booking')
  expect(action.createBooking.mock.calls[1][7]).toBe(eventId)
})

it('brings the confirmation into view, because it is shorter than the form it replaces', async () => {
  const seen = vi.fn()
  Element.prototype.scrollIntoView = seen
  action.createBooking.mockResolvedValue({ data: undefined })
  await render()
  await click('Confirm booking')
  expect(host.querySelector('[role=status]')?.textContent).toContain('You are booked.')
  expect(seen).toHaveBeenCalled()
})
