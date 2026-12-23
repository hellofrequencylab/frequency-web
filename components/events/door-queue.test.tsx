// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { scanTicketAtDoor, syncDoorScans } from '@/app/(main)/scan/door/[slug]/actions'
import { listQueuedScans } from '@/lib/events/door-queue'
import { DoorScanner } from './door-scanner'

// A SIMULATION of a phone losing its connection: the server actions are mocked and nothing is a real device.
vi.mock('@/app/(main)/scan/door/[slug]/actions', () => ({
  scanTicketAtDoor: vi.fn(), startDoorPayment: vi.fn(), admitAtDoor: vi.fn(), syncDoorScans: vi.fn(),
}))

const EVENT = '00000000-0000-4000-8000-000000000001'
const TOKEN = 't' + 'a'.repeat(32) + '.' + 'b'.repeat(22)
const host = document.createElement('div')
let root: ReturnType<typeof createRoot>
const button = (text: string) => Array.from(host.querySelectorAll('button')).find((b) => b.textContent === text)
const click = (text: string) => act(async () => { expect(button(text), text).toBeDefined(); button(text)!.click() })
async function enter(value: string) {
  const input = host.querySelector('input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await click('Check ticket')
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    get length() { return kept.size }, key: (i: number) => [...kept.keys()][i] ?? null,
    getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k),
  })
  vi.mocked(scanTicketAtDoor).mockRejectedValue(new Error('offline'))
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<DoorScanner eventId={EVENT} slug="open-studio" title="Open Studio" initialCounts={{ in: 0, total: 2 }} shift="pass" />))
  await click('Enter ticket manually')
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

it('keeps an unanswered scan, refuses the same ticket again, then sends it once and reports the answer', async () => {
  vi.mocked(syncDoorScans).mockRejectedValueOnce(new Error('offline'))
  await enter(TOKEN)
  expect(host.textContent).toContain('Saved, not checked in yet')
  expect(host.textContent).not.toContain('Checked in')
  expect(host.textContent).toContain('1 scan waiting to send')
  await click('Scan next')
  await enter(TOKEN)
  expect(host.textContent).toContain('Already scanned on this phone')
  expect(listQueuedScans(localStorage)).toHaveLength(1)

  await act(async () => { window.dispatchEvent(new Event('online')) })
  expect(listQueuedScans(localStorage)).toHaveLength(1)
  expect(host.textContent).toContain('No connection yet')

  const [{ id }] = listQueuedScans(localStorage)
  vi.mocked(syncDoorScans).mockResolvedValue({ ok: true, scans: [{ id, outcome: 'duplicate', holderName: 'Mia Local' }], counts: { in: 1, total: 2 } })
  await click('Send now')
  expect(syncDoorScans).toHaveBeenLastCalledWith(EVENT, 'pass', [expect.objectContaining({ id, token: TOKEN })])
  expect(listQueuedScans(localStorage)).toHaveLength(0)
  expect(host.textContent).toContain('Already in before the scan was sent: Mia Local')
  expect(host.textContent).toContain('1 of 2 checked in')
})

it('keeps scans it could not send because the sender was refused or signed out', async () => {
  await enter(TOKEN)
  for (const [error, text] of [['forbidden', 'This account cannot send them'], ['signed_out', 'Sign in again']] as const) {
    vi.mocked(syncDoorScans).mockResolvedValue({ ok: false, error })
    await click('Send now')
    expect(host.textContent).toContain(text)
    expect(listQueuedScans(localStorage)).toHaveLength(1)
  }
})

it('says nothing is confirmed when the phone cannot store the scan', async () => {
  vi.stubGlobal('localStorage', { length: 0, key: () => null, setItem: () => { throw new Error('quota') } })
  await enter(TOKEN)
  expect(host.textContent).toContain('Check-in unconfirmed')
})
