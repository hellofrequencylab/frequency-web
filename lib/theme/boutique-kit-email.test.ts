import { describe, expect, it } from 'vitest'
import { BOUTIQUE_EMAIL_TYPES, boutiqueKitEmail } from '@/lib/theme/boutique-kit-email'

// THE BOUTIQUE THEME'S ELEVEN EMAILS (LIVE-4281): Shear's letters made public. Email-safe, every type drawn, the Space's own logo
// or its name as the wordmark, and no client name, mark or sample fact shipped as a default.
const BRAND = { name: 'Linden House', postalLine: '128 Linden Lane, Suite 2', siteUrl: 'https://lindenhouse.example', unsubscribeUrl: 'https://frequencylocal.com/unsubscribe/s' }

describe('Boutique kit emails', () => {
  it('draws all eleven, email-safe: tables, inline hex, no CSS variable or class', () => {
    expect(BOUTIQUE_EMAIL_TYPES).toHaveLength(11)
    for (const type of BOUTIQUE_EMAIL_TYPES) {
      const m = boutiqueKitEmail(type, BRAND)
      expect(m.subject.length, type).toBeGreaterThan(2)
      expect(m.html, type).toContain('role="presentation"')
      expect(m.html, type).not.toMatch(/var\(--|class="|<style/)
      expect(m.html, type).toContain(BRAND.unsubscribeUrl)
      expect(m.html, type).toContain('>Linden House<')
      expect(m.text, type).toContain(BRAND.postalLine)
    }
  })

  it('names no real studio, person, mark, policy or price', () => {
    for (const type of BOUTIQUE_EMAIL_TYPES) {
      const { html, text } = boutiqueKitEmail(type, BRAND)
      expect(html + text, type).not.toMatch(/karma|shear|karmic|suite b|30%|\$\d|Sharla|April|Kacie|Visa|ending \d|\/sites\/shear\//i)
      expect(text, type).not.toMatch(/—|!/)
    }
  })

  it('draws the Space’s https logo when it has one, else its name', () => {
    expect(boutiqueKitEmail('welcome', { ...BRAND, logo: 'https://cdn.example/logo.png' }).html).toContain('src="https://cdn.example/logo.png"')
    expect(boutiqueKitEmail('welcome', { ...BRAND, logo: 'http://insecure.example/logo.png' }).html).not.toContain('insecure.example')
  })

  it('draws the ticket, the total, the items, the quote and the rating when a send has them', () => {
    const ticket = boutiqueKitEmail('booking-confirmation', BRAND, { date: '2027-01-21T10:00:00Z', rows: [{ label: 'Service', value: 'Facial' }] })
    expect(ticket.html).toContain('>21<')
    expect(ticket.text).toContain('Thursday, Jan 21, 10:00 AM')
    expect(boutiqueKitEmail('receipt', BRAND, { rows: [{ label: 'Facial', value: '$120.00' }], total: ['Paid', '$120.00'] }).html).toContain('border-top:2px solid #1f261c')
    expect(boutiqueKitEmail('order', BRAND, { items: [{ title: 'Hair oil', price: '$32.00' }] }).text).toContain('Hair oil · $32.00')
    expect(boutiqueKitEmail('inquiry', BRAND, { quote: 'Is Saturday free?' }).html).toContain('“Is Saturday free?”')
    expect(boutiqueKitEmail('review-request', BRAND).html).toContain('rating=5')
  })

  it('only links to https, mailto or tel', () => {
    const m = boutiqueKitEmail('welcome', BRAND, { ctaUrl: 'javascript:alert(1)', image: 'http://insecure.example/x.jpg' })
    expect(m.html).not.toContain('javascript:')
    expect(m.html).not.toContain('insecure.example')
  })
})
