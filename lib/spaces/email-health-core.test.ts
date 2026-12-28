import { describe, it, expect } from 'vitest'
import { COMPLAINT_CEILING, pct, sendingHealth } from './email-health-core'

const base = { sent: 1000, delivered: 990, bounced: 10, complained: 0, bounceRate: 0.01, complaintRate: 0 }

describe('sendingHealth (EMAIL-206)', () => {
  it('says nothing before anything was sent', () => {
    expect(sendingHealth({ ...base, sent: 0 })).toBeNull()
  })
  it('reads calm under the line', () => {
    const h = sendingHealth(base)!
    expect(h.warn).toBe(false)
    expect(h.line).toContain('under the 0.1% mark')
    expect(h.line).toContain('1,000 sent')
  })
  it('warns above the line', () => {
    const h = sendingHealth({ ...base, complained: 2, complaintRate: 0.002 })!
    expect(h.warn).toBe(true)
    expect(h.line).toContain('0.2%')
  })
  it('keeps the 0.1% ceiling and trims percentages', () => {
    expect(COMPLAINT_CEILING).toBe(0.001)
    expect(pct(0.0123)).toBe('1.23%')
    expect(pct(0.02)).toBe('2%')
  })
})
