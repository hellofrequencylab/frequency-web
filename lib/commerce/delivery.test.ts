import { describe, expect, it } from 'vitest'
import { deliveryGap, productKindForDelivery, readDelivery, safeDeliveryUrl, sanitizeDelivery } from './delivery'

describe('product delivery (SCAN-1460)', () => {
  it('accepts only http(s) links', () => {
    expect(safeDeliveryUrl('https://example.com/file.pdf')).toBe('https://example.com/file.pdf')
    expect(safeDeliveryUrl('  http://example.com ')).toBe('http://example.com/')
    expect(safeDeliveryUrl('javascript:alert(1)')).toBeNull()
    expect(safeDeliveryUrl('data:text/html,hi')).toBeNull()
    expect(safeDeliveryUrl('not a url')).toBeNull()
    expect(safeDeliveryUrl(42)).toBeNull()
  })

  it('sanitizes a form value and drops fields the mode does not use', () => {
    expect(sanitizeDelivery({ mode: 'gift_card', url: 'https://x.com', label: 'Go', note: ' Thanks! ' })).toEqual({
      mode: 'gift_card',
      note: 'Thanks!',
    })
    expect(sanitizeDelivery({ mode: 'link', url: 'https://x.com/course', label: 'Open the course' })).toEqual({
      mode: 'link',
      url: 'https://x.com/course',
      label: 'Open the course',
    })
    expect(sanitizeDelivery({ mode: 'download', url: 'javascript:x' })).toEqual({ mode: 'download' })
    expect(sanitizeDelivery({ mode: 'teleport' })).toEqual({ mode: 'ship' })
    expect(sanitizeDelivery(null)).toEqual({ mode: 'ship' })
  })

  it('stores ship as physical and every other mode as digital', () => {
    expect(productKindForDelivery('ship')).toBe('physical')
    expect(productKindForDelivery('download')).toBe('digital')
    expect(productKindForDelivery('gift_card')).toBe('digital')
    expect(productKindForDelivery('link')).toBe('digital')
  })

  it('reads a row with no stored delivery from its kind', () => {
    expect(readDelivery('physical', {})).toEqual({ mode: 'ship' })
    expect(readDelivery('digital', null)).toEqual({ mode: 'download' })
    expect(readDelivery('service', { delivery: { mode: 'link' } })).toBeNull()
    expect(readDelivery('journey', {})).toBeNull()
  })

  it('lets the kind win when the stored mode disagrees with it', () => {
    expect(readDelivery('physical', { delivery: { mode: 'gift_card', note: 'n' } })).toEqual({ mode: 'ship', note: 'n' })
    expect(readDelivery('digital', { delivery: { mode: 'ship' } })).toEqual({ mode: 'download' })
    expect(readDelivery('digital', { delivery: { mode: 'gift_card' } })).toEqual({ mode: 'gift_card' })
  })

  it('names what is missing before a download or link works', () => {
    expect(deliveryGap({ mode: 'download' })).toMatch(/download link/)
    expect(deliveryGap({ mode: 'link' })).toMatch(/link buyers/)
    expect(deliveryGap({ mode: 'download', url: 'https://x.com' })).toBeNull()
    expect(deliveryGap({ mode: 'gift_card' })).toBeNull()
    expect(deliveryGap({ mode: 'ship' })).toBeNull()
  })
})
