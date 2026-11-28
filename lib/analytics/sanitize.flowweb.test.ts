import { describe, expect, it } from 'vitest'
import { pixelSafeAttributionQuery } from './sanitize'

describe('FlowWeb traffic keeps its source in GA4 (SCAN-1370)', () => {
  it('keeps the flowweb pairs and still drops an unknown one', () => {
    expect(pixelSafeAttributionQuery('?utm_source=flowweb&utm_medium=founder_email&utm_content=d-1')).toBe('?utm_source=flowweb&utm_medium=founder_email')
    expect(pixelSafeAttributionQuery('?utm_source=flowweb&utm_medium=email')).toBe('?utm_source=flowweb&utm_medium=email')
    expect(pixelSafeAttributionQuery('?utm_source=flowweb&utm_medium=whatever')).toBe('')
  })
})

describe('Space intents stay off pixels (SCAN-1374)', () => {
  it('drops intents from what GA4 receives', async () => {
    const { pixelSafeProps } = await import('./sanitize')
    expect(pixelSafeProps({ intents: 'bookings,events', kit: 'new-world' })).toEqual({ kit: 'new-world' })
  })
})
