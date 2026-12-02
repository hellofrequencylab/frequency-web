import { describe, expect, it } from 'vitest'
import {
  DEAL_EMAIL_TEMPLATES,
  OUTREACH_BETA_NAME,
  PERSONAL_LINE,
  fillDealTemplate,
  hasUnfilledTemplate,
  outreachLinks,
  templateForDeal,
} from './deal-email-templates'

const links = outreachLinks('https://frequencylocal.com', '/spaces/danieltyack/book?service=abc', 'found_event')
const fill = { name: 'Mara Lin', senderName: 'Daniel Tyack', callLink: links.callLink, startLink: links.startLink }

describe('outreach templates', () => {
  it('picks by how we found them, and the follow-up once contacted', () => {
    expect(templateForDeal('found_event', 'Lead').id).toBe('found_event')
    expect(templateForDeal('event_claim', null).id).toBe('found_event')
    expect(templateForDeal('flowweb', 'Lead').id).toBe('flowweb')
    expect(templateForDeal('business_card', 'Lead').id).toBe('business_card')
    expect(templateForDeal(null, null).id).toBe('business_card')
    expect(templateForDeal('found_event', 'Contacted').id).toBe('follow_up')
  })

  it('every template has one call ask, names the beta, and carries no em dash or exclamation point', () => {
    for (const t of DEAL_EMAIL_TEMPLATES) {
      expect(t.body).toContain('{call_link}')
      expect(t.body).toContain(OUTREACH_BETA_NAME)
      expect(t.body).toContain('January 31')
      expect(`${t.subject}${t.body}`).not.toMatch(/[—–!]/)
      expect(t.body.split(/\s+/).length).toBeLessThan(160)
      if (t.id !== 'follow_up') expect(t.body).toContain('10 founding businesses')
    }
  })

  it('fills name, sender and tagged links, and keeps the personal line for a person to replace', () => {
    const out = fillDealTemplate(templateForDeal('found_event', 'Lead'), fill)
    expect(out.body.startsWith('Hi Mara,')).toBe(true)
    expect(out.body).toContain("I'm Daniel from Frequency")
    expect(out.body).toContain('utm_campaign=creator-beta-dec')
    expect(out.body).toContain('/create-a-space?utm_source=deal_email')
    expect(out.body).toContain(PERSONAL_LINE)
    expect(hasUnfilledTemplate(out.body)).toBe(true)
    expect(hasUnfilledTemplate(out.body.replace(PERSONAL_LINE, 'Loved your Sunday sound bath.'))).toBe(false)
  })

  it('reads "Hi there" with no name and drops a link line it cannot fill', () => {
    const out = fillDealTemplate(templateForDeal('flowweb', 'Lead'), { ...fill, name: null, startLink: null })
    expect(out.subject).toBe('What you are building')
    expect(out.body.startsWith('Hi there,')).toBe(true)
    expect(out.body).not.toContain('{start_link}')
    expect(out.body).not.toContain('poke around')
  })
})
