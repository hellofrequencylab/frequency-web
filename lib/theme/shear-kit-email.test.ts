import { describe, expect, it } from 'vitest'
import { SHEAR_EMAIL_TYPES, shearKitEmail } from '@/lib/theme/shear-kit-email'

// THE SHEAR THEME'S ELEVEN EMAILS (LIVE-3853): email-safe, every type drawn, the design's blocks when a send has the facts, and no
// sample fact shipped as a default.
const BRAND = { name: 'Shear Karma', postalLine: '2810 Pio Pico Drive, Suite B, Carlsbad, CA 92008', siteUrl: 'https://shearkarma.frequencylocal.com', unsubscribeUrl: 'https://frequencylocal.com/unsubscribe/s' }

describe('Shear kit emails', () => {
  it('draws all eleven, email-safe: tables, inline hex, PNG marks, no CSS variable or class', () => {
    expect(SHEAR_EMAIL_TYPES).toHaveLength(11)
    for (const type of SHEAR_EMAIL_TYPES) {
      const m = shearKitEmail(type, BRAND)
      expect(m.subject.length, type).toBeGreaterThan(2)
      expect(m.html, type).toContain('role="presentation"')
      expect(m.html, type).not.toMatch(/var\(--|class="|<style/)
      expect(m.html, type).toContain('/sites/shear/logo/shear-karma-mark-ink.png')
      expect(m.html, type).toContain('/sites/shear/logo/shear-karma-mark-sand.png')
      expect(m.html, type).toContain(BRAND.unsubscribeUrl)
      expect(m.text, type).toContain(BRAND.postalLine)
    }
  })

  it('ships no sample person, price, date or number as a default', () => {
    for (const type of SHEAR_EMAIL_TYPES) {
      const { html, text } = shearKitEmail(type, BRAND)
      expect(html + text, type).not.toMatch(/\$\d|Sharla|April|Kacie|Visa|ending \d|SK-\d/)
      expect(text, type).not.toMatch(/—|!/)
    }
  })

  it('draws the ticket, the total, the items, the quote and the rating when a send has them', () => {
    const ticket = shearKitEmail('booking-confirmation', BRAND, { date: '2027-01-21T10:00:00Z', rows: [{ label: 'Service', value: 'Scalp Spa' }] })
    expect(ticket.html).toContain('>21<')
    expect(ticket.text).toContain('Thursday, Jan 21, 10:00 AM')
    expect(shearKitEmail('receipt', BRAND, { rows: [{ label: 'The Journey', value: '$2,222.00' }], total: ['Paid', '$2,222.00'] }).html).toContain('border-top:2px solid #1f261c')
    expect(shearKitEmail('order', BRAND, { items: [{ title: 'Scalp oil', price: '$38.00' }] }).text).toContain('Scalp oil · $38.00')
    expect(shearKitEmail('inquiry', BRAND, { quote: 'Is Saturday free?' }).html).toContain('“Is Saturday free?”')
    expect(shearKitEmail('review-request', BRAND).html).toContain('rating=5')
  })

  it('only links to https, mailto or tel', () => {
    const m = shearKitEmail('welcome', BRAND, { ctaUrl: 'javascript:alert(1)', image: 'http://insecure.example/x.jpg' })
    expect(m.html).not.toContain('javascript:')
    expect(m.html).not.toContain('insecure.example')
  })
})
