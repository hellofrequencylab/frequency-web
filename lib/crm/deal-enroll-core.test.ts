import { describe, expect, it } from 'vitest'
import { FOUNDER_SEQUENCES } from '@/lib/crm/founder-outreach-copy'
import { dripMergeValues, fillDripMergeFields } from '@/lib/spaces/drip-merge'
import {
  claimLinkFor,
  claimTokensInNotes,
  cleanPersonalLine,
  dealEmail,
  dealFirstName,
  enrollContext,
  founderKeyForSequenceName,
  hasMoneyWords,
  holdReason,
  isLeadStage,
  openerFromNotes,
  previewVariant,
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
  it('opens with a line said to them, never a description of them or the FlowWeb stamp (owner 2026-12-03)', () => {
    // A description reads "Hey Maya, Runs a weekly sound bath...": not an opener, so the row is held.
    expect(openerFromNotes(NOTES)).toBe('')
    expect(openerFromNotes('Found by FlowWeb (hunt: Frequency event creators, region: north-county-sd).\nOrganization: Soul of Yoga')).toBe('')
    expect(openerFromNotes('Email: a@b.com\nhttps://x.com\n- I saw your pottery nights for kids in Vista \u2014 mostly weekends')).toBe(
      'I saw your pottery nights for kids in Vista, mostly weekends.',
    )
    expect(openerFromNotes('Sound meditation teacher.\nOpening line: Your full moon sound bath at Moonlight Beach looked lovely')).toBe(
      'Your full moon sound bath at Moonlight Beach looked lovely.',
    )
    // A title is not the end of a sentence.
    expect(openerFromNotes('I saw the New Moms Meetup co-hosted by Dr. Lisel Lewis in Solana Beach.')).toBe(
      'I saw the New Moms Meetup co-hosted by Dr. Lisel Lewis in Solana Beach.',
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

  it('holds a listed event that was taken down or has already happened (LIVE-3252)', () => {
    const ctx = { event_name: 'Flow Tide Sessions', claim_link: 'https://x' }
    const now = Date.parse('2026-12-08T00:00:00Z')
    expect(holdReason('listed_event', 'Runs a sound bath.', ctx, { startsAt: '2026-12-10T18:00:00Z', removedAt: '2026-12-08T23:29:13Z' }, now)).toBe('event_removed')
    expect(holdReason('listed_event', 'Runs a sound bath.', ctx, { startsAt: '2026-11-15T09:00:00Z', removedAt: null }, now)).toBe('event_passed')
    expect(holdReason('listed_event', 'Runs a sound bath.', ctx, { startsAt: '2026-12-10T18:00:00Z', removedAt: null }, now)).toBeNull()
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
    expect(openerFromNotes('I saw your free first class.\nI saw your pottery nights for kids in Vista.')).toBe('I saw your pottery nights for kids in Vista.')
    expect(openerFromNotes('Opening line: Your classes are free to try.')).toBe('')
  })

  it('tells Vera no money words', () => {
    expect(VERA_LINE_SYSTEM).toMatch(/No money words/)
  })
})

describe('venues get the venue sequence', () => {
  it('routes a FlowWeb cafe Deal to venue, not come_host, using its title and notes', () => {
    const cafe = deal({ source: 'flowweb', title: 'Pannikin Coffee', notes: 'Hunt: Businesses that host the community\nHosts a Tuesday open mic in the back room.', event: null, contactEmail: 'hi@pannikin.test' })
    // Owner 2026-12-09: community places where people gather for events count, so a cafe with an open mic is in.
    expect(screenDeal(cafe, opts({ key: 'venue' }))).toEqual({ email: 'hi@pannikin.test' })
    expect(screenDeal(cafe, opts({ key: 'come_host' }))).toEqual({ skip: 'other_sequence' })
    expect(openerFromNotes(cafe.notes)).toBe('')
    expect(openerFromNotes(`${cafe.notes}\nOpening line: I heard about the Tuesday open mic in your back room.`)).toBe('I heard about the Tuesday open mic in your back room.')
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
    // Always set, so the runner never falls back to the first word of a business name.
    expect(enrollContext(deal({ dealContactName: null }), 'https://f.test').first_name).toBe('there')
  })
})

describe('first names (owner 2026-12-03: "the names are crazy")', () => {
  const name = (title: string, email: string | null = null, contactName: string | null = null, dealContactName: string | null = null) =>
    dealFirstName({ title, contactName, dealContactName }, email)

  it('never greets a business, a place, a title or a handle', () => {
    expect(name('Oceanside Museum of Art', 'info@oma-online.org')).toBe('')
    expect(name('The Nurture Collective', 'info@x.com')).toBe('')
    expect(name('Fire and Mud Studios', 'fireandmudstudios@gmail.com')).toBe('')
    expect(name('Covet Art Gallery (Oceanside)', 'covetartgallery@gmail.com')).toBe('')
    expect(name('RISE Spiritual Center', 'contact@rise.com')).toBe('')
    expect(name('askHUH?', null, 'krissie')).toBe('')
  })

  it('finds the person in brackets, past a title, and in their own name', () => {
    expect(name('The Hop Stop (Rebecca Saldivar)', 'rebecca@thehopstopsd.com')).toBe('Rebecca')
    expect(name('Fern Acupuncture (Dr. Elise Lasko)', 'elise@fernacupuncture.com', 'Dr. Elise Lasko')).toBe('Elise')
    expect(name('Pamo Valley Winery Tasting Room (Jennifer Lane)', 'info@pamovalleywinery.com')).toBe('Jennifer')
    expect(name('Cinderella de Groot (Femme Flow Dance)', 'info@divinelightcollective.com')).toBe('Cinderella')
    expect(name('Happy Blue Marble (Elizabeth)', 'hi@happybluemarble.com', 'Happy Blue Marble', 'Elizabeth (Happy Blue Marble)')).toBe('Elizabeth')
  })

  it('greets the person the address belongs to, or "there" when it is someone it cannot place', () => {
    expect(
      dealFirstName({ title: 'Duck Foot Brewing Leucadia (Matt DelVecchio)', contactName: null, dealContactName: null, notes: 'Organization: Duck Foot Brewing (Kenna Quiroga, events contact)' }, 'kenna@duckfootbeer.com'),
    ).toBe('Kenna')
    expect(name('Duck Foot Brewing Leucadia (Matt DelVecchio)', 'kenna@duckfootbeer.com')).toBe('')
    expect(name('Carruth Cellars (Jen Dredla)', 'jen@carruthcellars.com')).toBe('Jen')
    expect(name('Erika Chaker', 'erika@erikachaker.com')).toBe('Erika')
    expect(name('Shiva J', 'contact@shivaj.com')).toBe('Shiva')
  })

  it('carries "there" into the email when no name reads as a person', () => {
    const ctx = enrollContext(deal({ title: 'Soul of Yoga', contactName: 'Soul of Yoga', dealContactName: null, contactEmail: 'info@soulofyoga.com' }), 'https://f.test')
    const values = dripMergeValues({ personalLine: 'x', context: ctx, contactName: 'Soul of Yoga', callLink: 'https://f.test/book' })
    expect(fillDripMergeFields('Hey {{first_name}},', values)).toBe('Hey there,')
  })
})

describe('who founder outreach is for (owner 2026-12-09)', () => {
  it('never queues an alcohol place, whatever else it hosts', () => {
    const tap = deal({ source: 'flowweb', title: 'Dogleg Brewing Co.', notes: 'Hosts a Sunday yoga class on the patio.', event: null, contactEmail: 'christina@doglegbrewingco.test' })
    expect(screenDeal(tap, opts({ key: 'venue' }))).toEqual({ skip: 'alcohol' })
    expect(screenDeal(deal({ title: 'Saddle Bar' }), opts())).toEqual({ skip: 'alcohol' })
    expect(screenDeal(deal({ title: 'Ramona Ranch', contactEmail: 'teri@ramonaranchwines.test' }), opts())).toEqual({ skip: 'alcohol' })
  })

  it('keeps a surname that only looks like one', () => {
    const teacher = deal({ title: 'Breath Circle', dealContactName: 'Mark Brewer', contactEmail: 'mark@breathcircle.test' })
    expect(screenDeal(teacher, opts())).toEqual({ email: 'mark@breathcircle.test' })
  })

  it('never queues a church, synagogue or mosque, but keeps spiritual places and a teacher whose class is held at one', () => {
    expect(screenDeal(deal({ title: 'North Coast Church', contactEmail: 'events@northcoast.test' }), opts())).toEqual({ skip: 'religious' })
    expect(screenDeal(deal({ title: 'Chabad of Carlsbad', contactEmail: 'rabbi@chabad.test' }), opts())).toEqual({ skip: 'religious' })
    expect(screenDeal(deal({ title: 'Islamic Center of North County', contactEmail: 'info@icnc.test' }), opts())).toEqual({ skip: 'religious' })
    expect(screenDeal(deal({ title: 'Seaside Center for Spiritual Living', contactEmail: 'education@seaside.test' }), opts())).toEqual({ email: 'education@seaside.test' })
    expect(screenDeal(deal({ title: 'Escondido Center of Self-Realization Fellowship', contactEmail: 'info@srf.test' }), opts())).toEqual({ email: 'info@srf.test' })
    const teacher = deal({ title: 'Morning Breath', dealContactName: 'Ana Ruiz', notes: `${NOTES}\nTeaches breathwork in the hall at St. Mark's Church.`, contactEmail: 'ana@morningbreath.test' })
    expect(screenDeal(teacher, opts())).toEqual({ email: 'ana@morningbreath.test' })
  })

  it('keeps community gathering places and leaves out a cold Deal that is not one, but never screens a person Daniel met', () => {
    const books = deal({ source: 'flowweb', title: 'Aber Stoat Books', notes: 'Hosts author readings.', event: null, contactEmail: 'hello@aberstoat.test' })
    expect(screenDeal(books, opts({ key: null }))).toEqual({ email: 'hello@aberstoat.test' })
    const realtor = deal({ source: 'flowweb', title: 'Coastal Homes Team', dealContactName: 'Pat Lee', notes: 'Realtor in Carlsbad.', event: null, contactEmail: 'pat@coastalhomes.test' })
    expect(screenDeal(realtor, opts({ key: null }))).toEqual({ skip: 'off_focus' })
    expect(screenDeal({ ...realtor, source: 'business_card' }, opts({ key: null }))).toEqual({ email: 'pat@coastalhomes.test' })
  })
})

// EMAIL-125: an organizer whose found event is a live private draft gets the private preview note, half with the card.
describe('private preview notes', () => {
  const draft = (over: Partial<NonNullable<DealEnrollFacts['event']>> = {}) =>
    deal({ source: 'flowweb', event: { title: 'Sunday Sound Bath', claimToken: TOKEN, claimedAt: null, organizerContact: null, privateDraft: true, ...over } })

  it('routes a live private draft to the private preview sequence, and nothing else to it', () => {
    expect(screenDeal(draft(), opts({ key: 'private_preview' }))).toEqual({ email: 'maya@example.com' })
    expect(screenDeal(draft(), opts({ key: 'come_host' }))).toEqual({ skip: 'other_sequence' })
    expect(screenDeal(deal({ source: 'flowweb' }), opts({ key: 'private_preview' }))).toEqual({ skip: 'other_sequence' })
    expect(screenDeal(draft({ removedAt: '2026-12-10T00:00:00Z' }), opts({ key: 'private_preview' }))).toEqual({ skip: 'other_sequence' })
  })

  it('holds a private preview with no event or a draft that is gone, like a listed event', () => {
    expect(holdReason('private_preview', 'Runs a sound bath.', {})).toBe('no_event')
    const ctx = { event_name: 'Sunday Sound Bath', claim_link: 'https://x' }
    const now = Date.parse('2026-12-08T00:00:00Z')
    expect(holdReason('private_preview', 'Runs a sound bath.', ctx, { startsAt: '2026-11-15T09:00:00Z', removedAt: null }, now)).toBe('event_passed')
    expect(holdReason('private_preview', 'Runs a sound bath.', ctx, { startsAt: '2026-12-20T09:00:00Z', removedAt: null }, now)).toBeNull()
  })

  it('stamps the card test arm on the enrollment, stable per Deal and about half and half', () => {
    const ctx = enrollContext(draft(), 'https://frequencylocal.com')
    expect(['card', 'text']).toContain(ctx.preview_variant)
    expect(enrollContext(draft(), 'https://frequencylocal.com').preview_variant).toBe(ctx.preview_variant)
    expect(enrollContext(deal(), 'https://frequencylocal.com').preview_variant).toBeUndefined()
    const arms = Array.from({ length: 1000 }, (_, i) => previewVariant(`deal-${i}-${i * 7919}`))
    const cards = arms.filter((a) => a === 'card').length
    expect(cards).toBeGreaterThan(430)
    expect(cards).toBeLessThan(570)
  })

  it('fills the private preview first note with their name, event and claim link', () => {
    const ctx = enrollContext(draft(), 'https://frequencylocal.com')
    const values = dripMergeValues({ personalLine: 'Your Sunday sound baths in Leucadia caught my eye.', context: ctx, callLink: 'https://frequencylocal.com/book' })
    const step = FOUNDER_SEQUENCES.private_preview.steps[0]
    const body = fillDripMergeFields(step.body, values)
    expect(body).toContain('Hey Maya, Your Sunday sound baths')
    expect(body).toContain('your Sunday Sound Bath could look')
    expect(body).toContain(`/events/claim/${TOKEN}`)
    expect(fillDripMergeFields(step.subject, values, { inline: true })).toBe('a private preview of your Sunday Sound Bath')
  })
})
