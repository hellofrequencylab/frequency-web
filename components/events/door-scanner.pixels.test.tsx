// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import sharp from 'sharp'
import { afterEach, expect, it, vi } from 'vitest'
import { scanTicketAtDoor } from '@/app/(main)/scan/door/[slug]/actions'
import { renderQrPng } from '@/lib/qr/render'
import { DoorScanner } from './door-scanner'

vi.mock('@/app/(main)/scan/door/[slug]/actions', () => ({
  scanTicketAtDoor: vi.fn(), startDoorPayment: vi.fn(), admitAtDoor: vi.fn(), syncDoorScans: vi.fn(),
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

it('reads generated ticket pixels through the software reader and accepts typed tickets when the camera is unavailable', async () => {
  const token = 't' + 'a'.repeat(32) + '.' + 'b'.repeat(22)
  const raw = await sharp(await renderQrPng(token, 320)).ensureAlpha().raw().toBuffer()
  const frame = new Uint8ClampedArray(raw)
  const stop = vi.fn()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('BarcodeDetector', undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4)
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(320)
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(320)
  const getImageData = vi.fn(() => ({ data: frame }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(), getImageData,
  } as unknown as CanvasRenderingContext2D)
  vi.mocked(scanTicketAtDoor).mockResolvedValue({
    ok: true, verdict: { kind: 'checked_in' }, token, holderName: 'Sample guest', admits: 1, counts: { in: 1, total: 2 },
  })
  for (const camera of [true, false]) {
    vi.mocked(scanTicketAtDoor).mockClear()
    const host = document.createElement('div')
    const root = createRoot(host)
    document.body.append(host)
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: camera ? { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) } : undefined,
    })
    try {
      await act(async () => root.render(
        <DoorScanner eventId="event" slug="class" title="Class" initialCounts={{ in: 0, total: 2 }} />,
      ))
      if (!camera) {
        const click = (label: string) => act(async () => {
          Array.from(host.querySelectorAll('button')).find(b => b.textContent === label)!.click()
        })
        await click('Enter ticket manually')
        const input = host.querySelector('input')!
        act(() => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, token)
          input.dispatchEvent(new Event('input', { bubbles: true }))
        })
        await click('Check ticket')
      } else {
        await act(async () => {
          await vi.waitFor(() => expect(scanTicketAtDoor).toHaveBeenCalled(), { timeout: 5000 })
        })
        expect(getImageData).toHaveBeenCalled()
      }
      expect(scanTicketAtDoor).toHaveBeenCalledExactlyOnceWith('event', 'class', token)
      expect(host.textContent).toContain('Checked in')
      expect(host.textContent).toContain('1 of 2 checked in')
    } finally {
      await act(async () => root.unmount())
      host.remove()
    }
  }
  expect(stop).toHaveBeenCalledTimes(1)
})
