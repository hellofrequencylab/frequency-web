// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { scanTicketAtDoor } from '@/app/(main)/scan/door/[slug]/actions'
import { DoorScanner } from './door-scanner'

vi.mock('@/app/(main)/scan/door/[slug]/actions', () => ({
  scanTicketAtDoor: vi.fn(), startDoorPayment: vi.fn(), admitAtDoor: vi.fn(),
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('offers a guest list and a camera retry, then releases the stream on close', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('BarcodeDetector', class { async detect() { return [] } })
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  const stop = vi.fn()
  const getUserMedia = vi.fn()
    .mockRejectedValueOnce(Object.assign(new Error('denied'), { name: 'NotAllowedError' }))
    .mockResolvedValue({ getTracks: () => [{ stop }] })
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(
      <DoorScanner eventId="evt" slug="open-house" title="Open House" initialCounts={{ in: 0, total: 2 }} />,
    ))
    expect(host.textContent).toContain('Allow camera access')
    expect(host.querySelector('a.underline')?.getAttribute('href')).toBe('/events/open-house/manage?section=guests')
    const retry = host.querySelector('button')
    expect(retry?.textContent).toContain('Retry camera')
    await act(async () => { retry?.click() })
    expect(getUserMedia).toHaveBeenCalledTimes(2)
    expect(host.textContent).toContain('Point at the ticket QR')
  } finally {
    await act(async () => root.unmount())
    Reflect.deleteProperty(navigator, 'mediaDevices')
  }
  expect(stop).toHaveBeenCalledTimes(1)
})

it('lets the host review an interrupted manual check without admitting or retrying automatically', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(scanTicketAtDoor).mockRejectedValueOnce(new Error('interrupted'))
    .mockResolvedValueOnce({ ok: false, error: 'unconfirmed' })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const click = async (text: string) => act(async () => {
    const button = Array.from(host.querySelectorAll('button')).find(b => b.textContent === text)
    expect(button).toBeDefined()
    button!.click()
  })
  try {
    await act(async () => root.render(
      <DoorScanner eventId="evt" slug="open-house" title="Open House" initialCounts={{ in: 0, total: 2 }} />,
    ))
    await click('Enter ticket manually')
    const input = host.querySelector('input')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'ticket-code')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click('Check ticket')
    expect(host.textContent).toContain('Check-in unconfirmed')
    await click('Review entered ticket')
    expect(host.querySelector('input')!.value).toBe('ticket-code')
    expect(scanTicketAtDoor).toHaveBeenCalledTimes(1)
    await click('Check ticket')
    await click('Scan next')
    expect(host.querySelector('input')!.value).toBe('')
    expect(scanTicketAtDoor).toHaveBeenCalledTimes(2)
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})

// A cohost runs the door and cannot open the Manage page. Every way out of the scanner must lead
// somewhere they can go.
it('gives someone without the Manage page a way out that works, and no guest list link', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(scanTicketAtDoor).mockResolvedValue({ ok: false, error: 'unconfirmed' })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const hrefs = () => Array.from(host.querySelectorAll('a')).map(a => a.getAttribute('href'))
  const click = async (text: string) => act(async () => {
    Array.from(host.querySelectorAll('button')).find(b => b.textContent === text)!.click()
  })
  try {
    await act(async () => root.render(
      <DoorScanner eventId="evt" slug="open-house" title="Open House" initialCounts={{ in: 0, total: 2 }} guestList={false} />,
    ))
    expect(host.querySelector('a[aria-label="Close scanner"]')?.getAttribute('href')).toBe('/events/open-house')
    expect(hrefs().some(h => h?.includes('/manage'))).toBe(false)
    await click('Enter ticket manually')
    expect(hrefs().some(h => h?.includes('/manage'))).toBe(false)
    const input = host.querySelector('input')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'ticket-code')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click('Check ticket')
    expect(host.textContent).toContain('Check-in unconfirmed')
    expect(host.textContent).toContain('Ask the host to check the guest list')
    expect(hrefs().some(h => h?.includes('/manage'))).toBe(false)
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})

it('tells someone whose door access ended who can scan, and offers the event page', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(scanTicketAtDoor).mockResolvedValue({ ok: false, error: 'forbidden' })
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(
      <DoorScanner eventId="evt" slug="open-house" title="Open House" initialCounts={{ in: 0, total: 2 }} />,
    ))
    await act(async () => { Array.from(host.querySelectorAll('button')).find(b => b.textContent === 'Enter ticket manually')!.click() })
    const input = host.querySelector('input')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'ticket-code')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => { Array.from(host.querySelectorAll('button')).find(b => b.textContent === 'Check ticket')!.click() })
    expect(host.textContent).toContain('Not allowed')
    expect(host.textContent).toContain('Only the host, cohosts and the Events team can check people in here.')
    const card = host.querySelector('[role="status"].space-y-3')!
    const links = Array.from(card.querySelectorAll('a')).map(a => [a.textContent, a.getAttribute('href')])
    // Their access ended, so the guest list would be a dead end too.
    expect(links).toEqual([['Back to the event', '/events/open-house']])
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})
