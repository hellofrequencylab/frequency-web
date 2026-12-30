// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import jsQR from 'jsqr'
import sharp from 'sharp'
import { DevicePreview, pilotTarget } from './device-preview'

afterEach(() => {
  vi.unstubAllGlobals()
})

it.each([
  'http://example.org',
  'https://user:pw@example.org',
  'file:///private',
  'https://localhost/',
  'https://127.0.0.1/',
  'https://example.org/%61dmin',
  'https://example.org/guide?token=abc',
  'https://example.org/events/calendar/abc',
  'https://example.org/#access_token=abc',
  'https://example.org/%0dfoo',
  'https://example.org/' + 'a'.repeat(1200),
])('withholds private or malformed destinations', (link) => {
  expect(pilotTarget(link)).toBeNull()
})

async function decode(bytes: Buffer) {
  const { data, info } = await sharp(bytes)
    .resize(440)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data
}

it('compares the exact address, encodes the intended fallback locally and drops stale results', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  const nfcMock = vi.fn()
  vi.stubGlobal('NDEFReader', nfcMock)
  const node = document.createElement('div')
  const root = createRoot(node)
  await act(() => root.render(<DevicePreview />))
  const [link, scanned] = node.querySelectorAll('input')
  const button = node.querySelector('button')!
  async function type(field: HTMLInputElement, value: string) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value)
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  try {
    expect(button.disabled).toBe(true)
    await type(link!, 'https://example.org/settings')
    expect(button.disabled).toBe(true)
    const dest = 'https://example.org/Guide?lang=en#first'
    await type(link!, dest)
    await type(scanned!, 'https://EXAMPLE.org:443/Guide?lang=en#first')
    expect(node.textContent).toContain('typed links match')
    for (const different of [
      'https://example.org/guide?lang=en#first',
      'https://example.org/Guide?lang=es#first',
      'https://example.org/Guide?lang=en#second',
    ]) {
      await type(scanned!, different)
      expect(node.textContent).toContain('links differ')
    }
    await act(async () => button.click())
    await vi.waitFor(async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
      expect(node.querySelector('a[download]'), node.textContent ?? '').toBeTruthy()
    })
    const bytes = (format: string) =>
      node
        .querySelector('a[download="fallback.' + format + '"]')!
        .getAttribute('href')!
        .split(',')[1]!
    expect(await decode(Buffer.from(bytes('png'), 'base64'))).toBe(dest)
    expect(await decode(Buffer.from(decodeURIComponent(bytes('svg'))))).toBe(dest)
    await type(link!, 'https://example.org/new')
    expect(node.querySelector('a[download]')).toBeNull()
    expect(scanned!.value).toBe('')
    expect(nfcMock).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  } finally {
    await act(() => root.unmount())
  }
})
