import { describe, expect, it } from 'vitest'
import { checkDealEmail, leadPageUrl, midTan, notesHaveSomethingTrue } from './first-touch-check'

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
  body: `Hey there, I came across Breath & Sound by the Sea, the Friday beach breathwork at 2300 Ocean St in Carlsbad, and it caught my eye. What a lovely way to start a weekend!

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and I listed your Friday breathwork on it with a link back to your page.

Is that okay? Here's exactly what it shows, and you can take it down in one tap: ${CLAIM}

Daniel Tyack
Founder`,
}

const BABA_PAGE = 'Baba Coffee Roasters. Small batch coffee roasted in Oceanside. Open mic every Thursday night on the patio.'
const GOLD_VENUE = {
  subject: 'thursday open mic',
  body: `Hey Robert, I came across the open mic every Thursday night on the patio at Baba Coffee. Love that Oceanside has a spot like that!

I'm Daniel, a neighbor here in North County. I'm building Frequency so people around here can find things to do close to home, and the beta is open now.

Want to come check it out?

Daniel Tyack
Founder, Frequency`,
}

// The listed-event intro the owner called "the worst intro" (2026-12-02, Yoga Fits Me): it told her what we did to
// her events and what to do about it before it said hello.
const JENNIFER_NOTES = `Organization: Yoga Fits Me (Jennifer Butler)
Email: namaste@yogafitsme.com
- Candlelight Sound Bath. Claim link: https://frequencylocal.com/events/claim/FNMkVBmNEaPxnNQtUydsE4VOEKeOAzBH
- Full Moon Sound Bath & Cacao Ceremony.`
const JENNIFER_BAD = {
  subject: 'Your sound baths are on Frequency (unclaimed)',
  body: `Hi Jennifer,

You've got two events listed on Frequency already, the Candlelight Sound Bath and the Full Moon Sound Bath & Cacao Ceremony. Both showed up in our local search, so we added them. Nobody's managing them yet.

You can claim both listings for free and add your upcoming December and January dates yourself. One link covers the whole series: https://frequencylocal.com/events/claim/FNMkVBmNEaPxnNQtUydsE4VOEKeOAzBH`,
}

describe('the checks before a Deal email is shown', () => {
  it('holds the Yoga Fits Me intro: it bossed her around before it said hello', () => {
    const why = checkDealEmail(JENNIFER_BAD, {
      firstTouch: true,
      allowedLinks: ['https://frequencylocal.com/q/abc123'],
      knownText: JENNIFER_NOTES,
      detailSource: 'Full Moon Sound Bath & Cacao Ceremony',
      signOff: 'Daniel Tyack\nFounder',
    }).join('\n')
    expect(why).toMatch(/opens "Hi", not "Hey"/)
    expect(why).toMatch(/subject reads like a system notice/)
    expect(why).toMatch(/reads like a system notice/)
    expect(why).toMatch(/about us, not them/)
    expect(why).toMatch(/money talk/)
    expect(why).toMatch(/link it should not/)
    expect(why).toMatch(/never asks a question/)
    expect(why).toMatch(/not signed "Daniel Tyack \/ Founder"/)
  })

  it('holds a first paragraph that asks before it says hello', () => {
    const ctx = { firstTouch: true, allowedLinks: [CLAIM], knownText: LISTED_NOTES, detailSource: 'Weekly Friday beach breathwork + sound + craniosacral at 2300 Ocean St, Carlsbad' }
    const asks = GOLD_LISTED.body.replace('What a lovely way to start a weekend!', `Grab it here: ${CLAIM}`)
    const why = checkDealEmail({ ...GOLD_LISTED, body: asks }, ctx).join('\n')
    expect(why).toMatch(/first paragraph carries a link/)
    expect(why).toMatch(/asks them to do something before/)
  })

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
    expect(why).toMatch(/a call or a demo/)
    expect(why).toMatch(/Creator Beta/)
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
      { subject: 'Re: your event', body: GOLD_VENUE.body.replace('I came across', 'I saw your place! I came across').replace('Want to come check it out?', 'Want to come check it out? Coffee Thursday?') },
      { firstTouch: true, allowedLinks: [], knownText: BABA_PAGE, detailSource: 'Open mic every Thursday night on the patio', venue: true },
    ).join('\n')
    expect(why).toMatch(/more than one question/)
    expect(why).toMatch(/more than one exclamation/)
    expect(why).toMatch(/pretends to be a reply/)
    expect(why).toMatch(/I saw your/)
  })

  it('holds any money talk: the listing is always free and a first note never says so', () => {
    const ctx = { firstTouch: true, allowedLinks: [], knownText: BABA_PAGE, detailSource: 'Open mic every Thursday night on the patio', venue: true }
    for (const line of ['Listing what you host is free through January 31.', 'Plans start at $49 a month.', 'Start a free trial.', 'There is no fee to list.']) {
      expect(checkDealEmail({ ...GOLD_VENUE, body: GOLD_VENUE.body.replace('and the beta is open now.', `and the beta is open now. ${line}`) }, ctx).join()).toMatch(/money talk/)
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

describe('a follow-up', () => {
  it('may offer the short look a first note never asks for', () => {
    const body = "Hi Robert, just floating this back up in case it got buried.\n\nIf you'd like, I'm happy to show you around the beta in 10 minutes. Grab any time that suits you: https://frequencylocal.com/call\n\nDaniel Tyack\nFounder, Frequency"
    expect(checkDealEmail({ subject: 'your vinyl nights', body }, { firstTouch: false, allowedLinks: ['https://frequencylocal.com/call'], knownText: '', detailSource: null })).toEqual([])
    expect(checkDealEmail({ subject: 'your vinyl nights', body }, { firstTouch: true, allowedLinks: ['https://frequencylocal.com/call'], knownText: '', detailSource: null }).join()).toMatch(/a call or a demo/)
  })
})

describe('emoji (owner 2026-12-02: "an appropriate emoji or two ... all skin tone emojis mid tan")', () => {
  const ctx = { firstTouch: false, allowedLinks: [], knownText: '', detailSource: null }
  it('makes every skin tone the medium one', () => {
    expect(midTan('Thanks \u{1F64F}')).toBe('Thanks \u{1F64F}\u{1F3FD}')
    expect(midTan('Hey \u{1F44B}\u{1F3FB}')).toBe('Hey \u{1F44B}\u{1F3FD}')
    expect(midTan('Waves \u{1F30A}')).toBe('Waves \u{1F30A}')
  })
  it('allows one or two in the body, none in the subject, and only the medium tone', () => {
    const body = (e: string) => `Hey Robert, the vinyl nights look fun ${e}\n\nWant to come check it out?\n\nDaniel Tyack\nFounder`
    expect(checkDealEmail({ subject: 'vinyl nights', body: body('\u{1F3B6}\u{1F64F}\u{1F3FD}') }, ctx).join()).not.toMatch(/emoji|tone/)
    expect(checkDealEmail({ subject: 'vinyl nights', body: body('\u{1F3B6}\u{1F3B6}\u{1F3B6}') }, ctx).join()).toMatch(/more than two emoji/)
    expect(checkDealEmail({ subject: 'vinyl nights \u{1F3B6}', body: body('') }, ctx).join()).toMatch(/subject has an emoji/)
    expect(checkDealEmail({ subject: 'vinyl nights', body: body('\u{1F64F}\u{1F3FB}') }, ctx).join()).toMatch(/medium tone/)
  })
})
