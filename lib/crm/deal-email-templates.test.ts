import { describe, expect, it } from 'vitest'
import { checkDealEmail } from './first-touch-check'
import {
  DEAL_EMAIL_TEMPLATES,
  PERSONAL_LINE,
  claimLinkInNotes,
  fillDealTemplate,
  greetingName,
  hasUnfilledTemplate,
  templateForDeal,
} from './deal-email-templates'

// LIVE-2980: first notes in the founder's voice, picked by what kind of lead this is.

const flowweb = (hunt: string, org: string) => ({ title: org, notes: `Found by FlowWeb (hunt: ${hunt}, region: north-county-sd).\nOrganization: ${org}` })

describe('founder outreach notes', () => {
  it('picks by kind of lead, and the follow-up once contacted', () => {
    expect(templateForDeal('found_event', 'Lead').id).toBe('found_event')
    expect(templateForDeal('business_card', 'Lead').id).toBe('business_card')
    expect(templateForDeal('referral', null).id).toBe('business_card')
    expect(templateForDeal('flowweb', 'Lead', flowweb('Businesses that host the community', 'Baba Coffee (Robert Pastor)')).id).toBe('venue')
    expect(templateForDeal('flowweb', 'Lead', flowweb('Venues and series hosts', 'ArtLabs Creative Collab team')).id).toBe('venue')
    expect(templateForDeal('flowweb', 'Lead', flowweb('Coaches and guides who host', 'Jacqueline Valdez')).id).toBe('come_host')
    expect(templateForDeal(null, null).id).toBe('come_host')
    expect(templateForDeal('found_event', 'Contacted').id).toBe('follow_up')
  })

  it('every first note is short, link-free but for a claim link, one question, and never pitches', () => {
    for (const t of DEAL_EMAIL_TEMPLATES) {
      expect(`${t.subject}${t.body}`).not.toMatch(/[—–]|utm_|case study|founding businesses|community collective|stitch|free|January|\$|trial|price/i)
      // LIVE-3252: the listed-event note's one question asks if the listing is okay, not to come check out the beta.
      if (t.firstTouch) expect(t.body).toMatch(t.id === 'found_event' ? /Is that okay\?/ : /come check (?:it|out the beta)/)
      if (t.firstTouch) expect(t.body).not.toMatch(/walkthrough|10[- ]minute|creator|rsvp|booking/i)
      if (!t.firstTouch) continue
      expect(t.body).not.toContain('{call_link}')
      expect(t.body.split(/\s+/).length).toBeLessThan(90)
      expect((t.body.match(/\?/g) ?? []).length).toBe(1)
    }
    expect(templateForDeal('flowweb', 'Lead', flowweb('Businesses that host the community', 'Baba Coffee')).body).not.toMatch(/creator/i)
  })

  it('greets the person in brackets, and a group as "there"', () => {
    expect(greetingName('Baba Coffee (Robert Pastor)')).toBe('Robert')
    expect(greetingName('Jacqueline Valdez')).toBe('Jacqueline')
    expect(greetingName('San Diego Watercolor Society')).toBeNull()
    expect(greetingName('Organizer unknown: Breath & Sound by the Sea')).toBeNull()
    expect(greetingName('askHUH?')).toBeNull()
  })

  it('fills a listed event with its claim link and signs as the founder, leaving the one line to write', () => {
    const claim = claimLinkInNotes('- Breath: 9 dates. Claim link: https://frequencylocal.com/events/claim/h9ut_W-x\n')
    expect(claim).toBe('https://frequencylocal.com/events/claim/h9ut_W-x')
    const out = fillDealTemplate(templateForDeal('found_event', 'Lead'), { name: 'Mara Lin', senderName: 'Daniel Tyack', thing: 'friday breathwork', claimLink: claim })
    expect(out.subject).toBe('your friday breathwork')
    expect(out.body.startsWith('Hey Mara, ')).toBe(true)
    expect(out.body).toContain(`you can take it down in one tap: ${claim}`)
    expect(out.body.endsWith('Daniel Tyack\nFounder')).toBe(true)
    expect(hasUnfilledTemplate(out.body)).toBe(true)
    const written = out.body.replace(PERSONAL_LINE, 'I came across your Friday beach breathwork in Carlsbad, and it caught my eye.')
    expect(hasUnfilledTemplate(written)).toBe(false)
    expect(checkDealEmail({ subject: out.subject, body: written }, { firstTouch: true, allowedLinks: [claim!], knownText: 'Friday beach breathwork in Carlsbad', detailSource: 'Friday beach breathwork in Carlsbad' })).toEqual([])
  })

  it('drops the claim sentence tail with no link, and someone else signs as themselves', () => {
    const out = fillDealTemplate(templateForDeal('found_event', 'Lead'), { name: null, senderName: 'Feargal Byrne' })
    expect(out.body.startsWith('Hey there,')).toBe(true)
    expect(out.body).toContain('you can take it down in one tap.')
    expect(out.body).not.toMatch(/\{|claim_link/)
    expect(out.body.endsWith('Feargal\nFrequency')).toBe(true)
  })
})
