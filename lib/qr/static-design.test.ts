import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import jsQR from 'jsqr'
import { printWidths, readStaticDesign, renderStaticDesign } from './static-design'

const design = {
  kind: 'frequency-static-qr',
  version: 1,
  href: 'https://example.org:8443/gather?x=1&b=%20#doors',
  width: 1024,
} as const

describe('QR Studio portable designs', () => {
  it.each(printWidths)('exports the same public link in both %i px images and the editable file', async (width) => {
    const input = { ...design, width }
    const files = await renderStaticDesign(input)
    const recovered = JSON.parse(decodeURIComponent(files.json.split(',')[1]!))
    expect(readStaticDesign(recovered)).toEqual(input)
    for (const bytes of [
      Buffer.from(files.png.split(',')[1]!, 'base64'),
      Buffer.from(decodeURIComponent(files.svg.split(',')[1]!)),
    ]) {
      const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      expect([info.width, info.height]).toEqual([width, width])
      expect([...data.subarray(0, 4)]).toEqual([255, 255, 255, 255])
      expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(input.href)
    }
  })
  it('drops unknown fields before opening an imported design', () => {
    expect(readStaticDesign({ ...design, markup: '<svg/>', saved: true })).toEqual(design)
  })
  it.each([
    null,
    [],
    'https://example.org',
    { ...design, version: 2 },
    { ...design, kind: 'other' },
    { ...design, width: 8192 },
    { ...design, width: '1024' },
    { ...design, href: {} },
    { ...design, href: 'javascript:void(0)' },
    { ...design, href: 'https://person:password@example.org/' },
    { ...design, href: 'https://127.0.0.1/' },
    { ...design, href: 'https://space.internal/' },
    { ...design, href: 'https://example.org/' + 'x'.repeat(1200) },
  ])('rejects unsupported or non-public designs %#', (value) => {
    expect(readStaticDesign(value)).toBeNull()
  })
  it('revalidates before rendering', async () => {
    await expect(renderStaticDesign({ ...design, href: 'http://example.org/' })).rejects.toThrow('Invalid QR design')
  })
})
