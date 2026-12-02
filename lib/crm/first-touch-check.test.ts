import { describe, expect, it } from 'vitest'
import { checkDealEmail, leadPageUrl, notesHaveSomethingTrue } from './first-touch-check'

// LIVE-2980: the gold notes pass; the seven-paragraph pitch that went to Baba Coffee on 2026-12-02 never would.

const BABA_NOTES = `Found by FlowWeb (hunt: Businesses that host the community, region: north-county-sd).
Organization: Baba Coffee (Robert Pastor)
Found at: https://babacoffee.com/
Email: info@babacoffee.com
Goal: a free 10-minute walkthrough (Creator Beta).`

const BABA_PITCH = {
  subject: 'What you are building, Robert',
  body: `Hi Robert,

Building something for your people usually means stitching five tools together and still shouting into the feed.

Baba Coffee is already a place people come back to, and that kind of regulars-and-regularity deserves more than an Instagram grid.

I'm Daniel from Frequency, a community collective of creators, teachers and hosts, with the tools to run events, memberships and bookings in one place. I think what you do belongs in it.

This December we're opening the doors as our Creator Beta: everything you need to run your community, free to try through January 31.

We're also choosing 10 founding businesses to work with closely this winter: hands-on setup help, in exchange for letting us share how it goes as a case study.

Book a free 10-minute walkthrough and we'll show you around and set things up together.
Pick a time: https://frequencylocal.com/spaces/frequency/book?service=e04a1d31&amp;utm_source=deal_email&amp;utm_campaign=creator-beta-dec

Or poke around first: https://frequencylocal.com/create-a-space?utm_source=deal_email

Daniel Tyack
Frequency`,
}

const LISTED_NOTES = `Weekly Friday beach breathwork + sound + craniosacral at 2300 Ocean St, Carlsbad. Posted from The Group's WhatsApp.
- Breath & Sound by the Sea: 9 dates (5 upcoming, next Dec 04), Carlsbad. Claim link: https://frequencylocal.com/events/claim/h9utWFldQ76anEFUtr6MIDKPlJTxxbLz`
const CLAIM = 'https://frequencylocal.com/events/claim/h9utWFldQ76anEFUtr6MIDKPlJTxxbLz'

const GOLD_LISTED = {
  subject: 'your friday breathwork',
  body: `Hi there, local here in North County. I came across your Breath & Sound by the Sea, the Friday beach breathwork at 2300 Ocean St in Carlsbad.

I added it to Frequency, a local calendar I'm building for gatherings around here. The listing is yours if you want it. Claiming it lets you fix the details and take RSVPs: ${CLAIM}

We're in beta and I'd love for you to come check it out. Happy to set it up with you in a 10-minute walkthrough. Want that?

Daniel, founder of Frequency`,
}

const BABA_PAGE = 'Baba Coffee Roasters. Small batch coffee roasted in Oceanside. Open mic every Thursday night on the patio.'
const GOLD_VENUE = {
  subject: 'thursday open mic',
  body: `Hi Robert, neighbor in North County here. I came across Baba Coffee and the open mic every Thursday night on your patio.

I'm building Frequency, a local calendar for the gatherings that happen around here, and a lot of them happen in places like yours. We're in beta right now, and I'd love for you to come check it out.

Open to a 10-minute walkthrough sometime? No pressure either way.

Daniel, founder of Frequency`,
}

describe('the checks before a Deal email is shown', () => {
  it('holds the Baba Coffee pitch for every reason it was wrong', () => {
    const why = checkDealEmail(BABA_PITCH, { firstTouch: true, allowedLinks: [], knownText: BABA_NOTES, detailSource: null, venue: true }).join('\n')
    expect(why).toMatch(/words; a first note stays under 90/)
    expect(why).toMatch(/tracking/)
    expect(why).toMatch(/HTML entities/)
    expect(why).toMatch(/link it should not/)
    expect(why).toMatch(/case study/)
    expect(why).toMatch(/stitching/)
    expect(why).toMatch(/community collective/)
    expect(why).toMatch(/calls a place a creator/)
    expect(why).toMatch(/never asks a question/)
    expect(why).toMatch(/no true line about them/)
  })

  it('passes the gold listed-event note, claim link and all', () => {
    expect(
      checkDealEmail(GOLD_LISTED, { firstTouch: true, allowedLinks: [CLAIM], knownText: LISTED_NOTES, detailSource: 'Weekly Friday beach breathwork + sound + craniosacral at 2300 Ocean St, Carlsbad' }),
    ).toEqual([])
  })

  it('passes the gold venue note when its line comes from their own page', () => {
    const ctx = { firstTouch: true, allowedLinks: [], knownText: `${BABA_NOTES}\n${BABA_PAGE}`, venue: true }
    expect(checkDealEmail(GOLD_VENUE, { ...ctx, detailSource: 'Open mic every Thursday night on the patio' })).toEqual([])
    // A line we cannot point to, or one that is only who and where, is held.
    expect(checkDealEmail(GOLD_VENUE, { ...ctx, detailSource: 'Live jazz every Sunday brunch' }).join()).toMatch(/not in anything we know/)
    expect(checkDealEmail(GOLD_VENUE, { ...ctx, detailSource: 'Organization: Baba Coffee (Robert Pastor)' }).join()).toMatch(/only who or where/)
  })

  it('holds a second question, an exclamation point, a reply subject and "I saw your"', () => {
    const why = checkDealEmail(
      { subject: 'Re: your event', body: GOLD_VENUE.body.replace('I came across', 'I saw your place! I came across').replace('No pressure either way.', 'Free Thursday?') },
      { firstTouch: true, allowedLinks: [], knownText: BABA_PAGE, detailSource: 'Open mic every Thursday night on the patio', venue: true },
    ).join('\n')
    expect(why).toMatch(/more than one question/)
    expect(why).toMatch(/exclamation/)
    expect(why).toMatch(/pretends to be a reply/)
    expect(why).toMatch(/I saw your/)
  })

  it('holds any money talk: the listing is always free and a first note never says so', () => {
    const ctx = { firstTouch: true, allowedLinks: [], knownText: BABA_PAGE, detailSource: 'Open mic every Thursday night on the patio', venue: true }
    for (const line of ['Listing what you host is free through January 31.', 'Plans start at $49 a month.', 'Start a free trial.', 'There is no fee to list.']) {
      expect(checkDealEmail({ ...GOLD_VENUE, body: GOLD_VENUE.body.replace("We're in beta right now", `${line} We're in beta right now`) }, ctx).join()).toMatch(/money talk/)
    }
  })
})

describe('what Vera may draw on', () => {
  it('finds nothing true in FlowWeb boilerplate, and something in real notes', () => {
    expect(notesHaveSomethingTrue(BABA_NOTES)).toBe(false)
    expect(notesHaveSomethingTrue(LISTED_NOTES)).toBe(true)
    expect(notesHaveSomethingTrue(null)).toBe(false)
  })

  it("reads their own page, never a social or ours", () => {
    expect(leadPageUrl(BABA_NOTES)).toBe('https://babacoffee.com/')
    expect(leadPageUrl('Web: https://www.heartcenteroh.com and https://www.pollymanke.com')).toBe('https://www.heartcenteroh.com')
    expect(leadPageUrl('Found at: https://instagram.com/x')).toBeNull()
    expect(leadPageUrl(LISTED_NOTES)).toBeNull()
  })
})
