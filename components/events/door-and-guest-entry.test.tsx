// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DoorScanner } from './door-scanner'
import { GuestRsvpForm } from './guest-rsvp-form'

const mocks = vi.hoisted(() => ({ submitGuestRsvp: vi.fn(), scanTicketAtDoor: vi.fn() }))
vi.mock('@/app/(main)/events/guest-rsvp-actions', () => ({ submitGuestRsvp: mocks.submitGuestRsvp }))
vi.mock('@/components/funnels/next-step-link', () => ({ FunnelNextStep: () => null }))
vi.mock('@/app/(main)/scan/door/[slug]/actions', () => ({
  scanTicketAtDoor: mocks.scanTicketAtDoor, startDoorPayment: vi.fn(), admitAtDoor: vi.fn(),
}))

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
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

function submit() {
  host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
}
it.each([true, false])('gives the same calendar link to guests without revealing a seat when full is %s', async isFull => {
  mocks.submitGuestRsvp.mockResolvedValue({ ok: true })
  await act(async () => root.render(<GuestRsvpForm slug="open house" eventId="e" isFull={isFull} />))
  host.querySelector<HTMLInputElement>('[name=email]')!.value = 'example@example.org'
  await act(async () => submit())
  expect(host.querySelector('a')?.getAttribute('href')).toBe('/events/open%20house/event.ics')
  expect(host.textContent).toContain('does not confirm a seat')
  expect(host.textContent).toContain('Check your email')
})

it('asks rather than promises when the host approves each guest (LIVE-4711)', async () => {
  await act(async () => root.render(<GuestRsvpForm slug="open" eventId="e" needsApproval />))
  expect(host.querySelector('button[type=submit]')?.textContent).toBe('Ask to join')
  expect(host.textContent).toContain('The host says yes to each guest.')
})

it('does not show a calendar reminder when the RSVP response was lost', async () => {
  mocks.submitGuestRsvp.mockRejectedValue(new Error('offline'))
  await act(async () => root.render(<GuestRsvpForm slug="open" eventId="e" />))
  await act(async () => submit())
  expect(host.querySelector('a[href*=".ics"]')).toBeNull()
  expect(host.textContent).toContain('Check your inbox')
})

it('allows manual check-in without a camera and guards a double submission after a lost response', async () => {
  mocks.scanTicketAtDoor.mockRejectedValueOnce(new Error('offline'))
  await act(async () => root.render(
    <DoorScanner eventId="evt" slug="open-house" title="Open House" initialCounts={{ in: 0, total: 1 }} />,
  ))
  const manual = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes('Enter ticket manually'))!
  act(() => manual.click())
  const input = host.querySelector<HTMLInputElement>('#door-ticket')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '  abcdefg  ')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => { submit(); submit() })
  expect(mocks.scanTicketAtDoor).toHaveBeenCalledWith('evt', 'open-house', 'abcdefg')
  expect(mocks.scanTicketAtDoor).toHaveBeenCalledTimes(1)
  expect(host.textContent).toContain('Check-in unconfirmed')
  expect(host.textContent).toContain('Check guest list')
})
