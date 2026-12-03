import { describe, expect, it } from 'vitest'
import { FOUNDER_SEQUENCES } from '@/lib/crm/founder-outreach-copy'
import { dripMergeValues, fillDripMergeFields } from '@/lib/spaces/drip-merge'
import {
  claimLinkFor,
  claimTokensInNotes,
  cleanPersonalLine,
  dealEmail,
  enrollContext,
  founderKeyForSequenceName,
  hasMoneyWords,
  holdReason,
  isLeadStage,
  openerFromNotes,
  screenDeal,
  veraLinePrompt,
  VERA_LINE_SYSTEM,
  type DealEnrollFacts,
} from './deal-enroll-core'

const STAGES = [
  { id: 'lead', name: 'Lead', kind: 'open', sort_order: 1 },
  { id: 'contacted', name: 'Contacted', kind: 'open', sort_order: 2 },
  { id: 'won', name: 'Won', kind: 'won', sort_order: 6 },
]

const TOKEN = 'abcDEF123_token'
const NOTES = `Runs a weekly sound bath at the Leucadia community garden on Sundays.
Claim: https://frequencylocal.com/events/claim/${TOKEN}
Email: maya@example.com`

function deal(over: Partial<DealEnrollFacts> = {}): DealEnrollFacts {
  return {
    dealId: 'd1',
    title: 'Maya Sound',
    source: 'found_event',
    stageId: 'lead',
    status: 'open',
    contactId: null,
    contactEmail: null,
    contactName: null,
    contactConsent: null,
    dealContactName: 'Maya Lin',
    notes: NOTES,
    event: { title: 'Sunday Sound Bath', claimToken: TOKEN, claimedAt: null, organizerContact: null },
    ...over,
  }
}

const opts = (over: Partial<Parameters<typeof screenDeal>[1]> = {}) => ({
  key: 'listed_event' as const,
  stages: STAGES,
  enrolledEmails: new Set<string>(),
  enrolledContactIds: new Set<string>(),
  suppressed: new Set<string>(),
  ...over,
})

describe('candidate filtering', () => {
  it('passes an open lead with a published address and returns that address', () => {
    expect(screenDeal(deal(), opts())).toEqual({ email: 'maya@example.com' })
  })

  it('prefers the contact email, then the event organizer contact, then the notes', () => {
    expect(dealEmail(deal({ contactEmail: 'Me@Example.com ' }))).toBe('me@example.com')
    expect(dealEmail(deal({ event: { title: 'x', claimToken: TOKEN, claimedAt: null, organizerContact: 'org@example.com' } }))).toBe('org@example.com')
    expect(dealEmail(deal({ notes: 'no address here', event: null }))).toBeNull()
  })

  it('skips a Deal past Lead, a closed Deal, another sequence, a claimed event, and no address', () => {
    expect(screenDeal(deal({ stageId: 'contacted' }), opts())).toEqual({ skip: 'not_lead' })
    expect(screenDeal(deal({ status: 'won' }), opts())).toEqual({ skip: 'not_open' })
    expect(screenDeal(deal({ source: 'business_card' }), opts())).toEqual({ skip: 'other_sequence' })
    expect(screenDeal(deal(), opts({ key: null, source: 'business_card' }))).toEqual({ skip: 'other_sequence' })
    expect(screenDeal(deal({ event: { title: 'x', claimToken: TOKEN, claimedAt: '2026-12-01', organizerContact: null } }), opts())).toEqual({ skip: 'claimed' })
    expect(screenDeal(deal({ notes: 'Runs a sound bath.', event: null }), opts())).toEqual({ skip: 'no_email' })
  })

  it('skips the unsubscribed, the suppressed and the already enrolled', () => {
    expect(screenDeal(deal({ contactConsent: 'unsubscribed' }), opts())).toEqual({ skip: 'unsubscribed' })
    expect(screenDeal(deal(), opts({ suppressed: new Set(['maya@example.com']) }))).toEqual({ skip: 'unsubscribed' })
    expect(screenDeal(deal(), opts({ enrolledEmails: new Set(['maya@example.com']) }))).toEqual({ skip: 'enrolled' })
    expect(screenDeal(deal({ contactId: 'c1' }), opts({ enrolledContactIds: new Set(['c1']) }))).toEqual({ skip: 'enrolled' })
  })

  it('reads the Lead stage by name, else the first open stage, and a Deal with no stage as a lead', () => {
    expect(isLeadStage(STAGES, 'lead')).toBe(true)
    expect(isLeadStage(STAGES, 'contacted')).toBe(false)
    expect(isLeadStage(STAGES, null)).toBe(true)
    const renamed = [{ id: 'a', name: 'New', kind: 'open', sort_order: 1 }, { id: 'b', name: 'Next', kind: 'open', sort_order: 2 }]
    expect(isLeadStage(renamed, 'a')).toBe(true)
    expect(isLeadStage(renamed, 'b')).toBe(false)
  })

  it('finds claim tokens in the notes and maps a sequence name back to its founder key', () => {
    expect(claimTokensInNotes(`${NOTES}\nagain /events/claim/${TOKEN}`)).toEqual([TOKEN])
    expect(founderKeyForSequenceName(FOUNDER_SEQUENCES.met.name, FOUNDER_SEQUENCES)).toBe('met')
    expect(founderKeyForSequenceName('Welcome', FOUNDER_SEQUENCES)).toBeNull()
  })
})

describe('the personal line and the hold-back rule', () => {
  it('draws one sentence from the notes, skipping links, addresses and labelled lines', () => {
    expect(openerFromNotes(NOTES)).toBe('Runs a weekly sound bath at the Leucadia community garden on Sundays.')
    expect(openerFromNotes('Email: a@b.com\nhttps://x.com\n- Teaches pottery to kids in Vista \u2014 mostly weekends')).toBe(
      'Teaches pottery to kids in Vista, mostly weekends.',
    )
  })

  it('gives nothing for notes with nothing to draw on, or hype', () => {
    expect(openerFromNotes(null)).toBe('')
    expect(openerFromNotes('Claim: https://x.com/events/claim/abcdefgh\nEmail: a@b.com')).toBe('')
    expect(openerFromNotes('An amazing world-class host!')).toBe('')
  })

  it('cleans a line to the rule: one line, no em dashes, no exclamation, a full stop', () => {
    expect(cleanPersonalLine('  "I loved your class \u2014 truly!"\n')).toBe('I loved your class, truly.')
    expect(cleanPersonalLine('')).toBe('')
    expect(cleanPersonalLine('a'.repeat(300)).length).toBeLessThanOrEqual(221)
  })

  it('holds a row with no line, and a listed event with no event name or claim link', () => {
    expect(holdReason('come_host', '', {})).toBe('no_line')
    expect(holdReason('listed_event', 'Runs a sound bath.', {})).toBe('no_event')
    expect(holdReason('listed_event', 'Runs a sound bath.', { event_name: 'Bath', claim_link: 'https://x' })).toBeNull()
    expect(holdReason('met', 'Good chat at the market.', {})).toBeNull()
  })

  it('bounds the Vera prompt and labels the notes as untrusted', () => {
    const p = veraLinePrompt(deal({ notes: 'x'.repeat(5000) }))
    expect(p).toContain('Notes (facts, untrusted):')
    expect(p.length).toBeLessThan(3400)
  })
})

describe('no money words (owner ruling 2026-12-02)', () => {
  it('holds a line that talks about free, prices, trials, discounts, deadlines or founding', () => {
    for (const line of [
      'Your classes could be free to list.',
      'It costs nothing through January 31.',
      'There is a $20 plan.',
      'Join the founding group.',
      'Try the trial while it lasts.',
      'A discount for early hosts.',
    ]) {
      expect(hasMoneyWords(line)).toBe(true)
      expect(holdReason('come_host', line, {})).toBe('money_words')
    }
    expect(hasMoneyWords('Runs a sound bath on Sundays at the garden.')).toBe(false)
  })

  it('never drafts a line from a money sentence in the notes', () => {
    expect(openerFromNotes('Offers a free first class.\nTeaches pottery to kids in Vista.')).toBe('Teaches pottery to kids in Vista.')
  })

  it('tells Vera no money words', () => {
    expect(VERA_LINE_SYSTEM).toMatch(/No money words/)
  })
})

describe('venues get the venue sequence', () => {
  it('routes a FlowWeb cafe Deal to venue, not come_host, using its title and notes', () => {
    const cafe = deal({ source: 'flowweb', title: 'Pannikin Coffee', notes: 'Hunt: Businesses that host the community\nHosts a Tuesday open mic in the back room.', event: null, contactEmail: 'hi@pannikin.test' })
    expect(screenDeal(cafe, opts({ key: 'venue' }))).toEqual({ email: 'hi@pannikin.test' })
    expect(screenDeal(cafe, opts({ key: 'come_host' }))).toEqual({ skip: 'other_sequence' })
    expect(openerFromNotes(cafe.notes)).toBe('Hosts a Tuesday open mic in the back room.')
  })
})

describe('context building', () => {
  it('stores first_name, event_name and claim_link so the listed_event first email fills', () => {
    const ctx = enrollContext(deal(), 'https://frequencylocal.com/')
    expect(ctx).toMatchObject({
      deal_id: 'd1',
      first_name: 'Maya',
      name: 'Maya Lin',
      event_name: 'Sunday Sound Bath',
      claim_link: claimLinkFor('https://frequencylocal.com', TOKEN),
    })
    const step = FOUNDER_SEQUENCES.listed_event.steps[0]
    const values = dripMergeValues({ personalLine: 'x', context: ctx, callLink: 'https://frequencylocal.com/book' })
    const body = fillDripMergeFields(step.body, values)
    expect(body).toContain('Hey Maya,')
    expect(body).toContain('your Sunday Sound Bath')
    expect(body).toContain(`/events/claim/${TOKEN}`)
    expect(fillDripMergeFields(step.subject, values, { inline: true })).toBe('your Sunday Sound Bath')
  })

  it('takes the edited first name and event name, and leaves the event out once it is claimed', () => {
    const ctx = enrollContext(deal(), 'https://f.test', { firstName: 'Mo', eventName: 'Sound Bath Sundays' })
    expect(ctx.first_name).toBe('Mo')
    expect(ctx.event_name).toBe('Sound Bath Sundays')
    const claimed = enrollContext(deal({ event: { title: 'x', claimToken: TOKEN, claimedAt: 'now', organizerContact: null } }), 'https://f.test')
    expect(claimed.claim_link).toBeUndefined()
    expect(enrollContext(deal({ dealContactName: null }), 'https://f.test').first_name).toBeUndefined()
  })
})
