// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { StaffScanForm } from './staff-scan-form'

const detect = vi.fn()
const getUserMedia = vi.fn()
const send = vi.fn()
const stop = vi.fn()
const stream = { getTracks: () => [{ stop }] }
const host = document.createElement('div')
const scan = () => host.querySelector('button')!.click()
let root: Root

beforeEach(async () => {
  vi.resetAllMocks()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', send)
  vi.stubGlobal('BarcodeDetector', class { detect = detect })
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  getUserMedia.mockResolvedValue(stream)
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<StaffScanForm />))
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  Reflect.deleteProperty(navigator, 'mediaDevices')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('releases the camera when permission arrives after Stop', async () => {
  let allow!: (value: typeof stream) => void
  getUserMedia.mockReturnValue(new Promise(resolve => { allow = resolve }))
  await act(async () => scan())
  await act(async () => scan())
  await act(async () => allow(stream))
  expect(stop).toHaveBeenCalledOnce()
  expect(detect).not.toHaveBeenCalled()
})

it('ignores a player code returned after Stop and blocks manual entry during capture', async () => {
  let resolveScan!: (results: { rawValue: string }[]) => void
  detect.mockReturnValue(new Promise(resolve => { resolveScan = resolve }))
  await act(async () => scan())
  expect(host.querySelector('input')!.disabled).toBe(true)
  await act(async () => scan())
  await act(async () => resolveScan([{ rawValue: 'previous-player' }]))
  expect(host.querySelector('input')!.disabled).toBe(false)
  expect(host.querySelector('input')!.value).toBe('')
  expect(send).not.toHaveBeenCalled()
})

it('keeps an interrupted check for a single retry and confirms replayed credit', async () => {
  detect.mockResolvedValue([{ rawValue: 'player-code' }])
  send.mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, replayed: true }) })
  await act(async () => scan())
  expect(host.textContent).toContain('Check not confirmed')
  expect(host.querySelector('input')!.value).toBe('player-code')
  await act(async () => {
    const form = host.querySelector('form')!
    form.requestSubmit()
    form.requestSubmit()
  })
  expect(send).toHaveBeenCalledTimes(2)
  expect(host.textContent).toContain('Already checked')
  expect(host.querySelector('input')!.value).toBe('')
})
