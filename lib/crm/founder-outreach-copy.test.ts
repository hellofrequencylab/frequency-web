import { describe, expect, it } from 'vitest'
import {
  FOUNDER_SEQUENCES,
  founderSequenceForSource,
  founderSequenceSeeds,
  walkthroughFollowupEmail,
  walkthroughFollowupKey,
  walkthroughFollowupSent,
  walkthroughMissedSkip,
  walkthroughNudgeSkip,
  withWalkthroughFollowupSent,
} from './founder-outreach-copy'
import { checkDealEmail } from './first-touch-check'
import { dripMergeValues, fillDripMergeFields } from '@/lib/spaces/drip-merge'

// FOUNDER OUTREACH COPY (LIVE-2932): relaxed and human, one question, no booking link on a first email.

const all = Object.values(FOUNDER_SEQUENCES).flatMap((s) => s.steps)
const words = (t: string) => t.split(/\s+/).filter(Boolean).length

describe('founder outreach copy', () => {
  it('passes every first note through the same checks as the Deal drawer, opening with them (owner 2026-12-02)', () => {
    const claim = 'https://frequencylocal.com/q/abc123'
    const line = 'Your Friday breathwork on the beach in Carlsbad caught my eye.'
    const values = dripMergeValues({ contactName: 'Mara Lopez', personalLine: line, context: { event_name: 'friday breathwork', claim_link: claim }, callLink: 'https://frequencylocal.com/call' })
    for (const [key, seq] of Object.entries(FOUNDER_SEQUENCES)) {
      const first = seq.steps[0]
      const note = { subject: fillDripMergeFields(first.subject, values, { inline: true }), body: fillDripMergeFields(first.body, values) }
      const why = checkDealEmail(note, {
        firstTouch: true,
        allowedLinks: [claim],
        knownText: line,
        detailSource: 'Friday breathwork on the beach in Carlsbad',
        venue: key === 'venue',
        signOff: 'Daniel Tyack\nFounder, Frequency\nfrequencylocal.com',
      })
      expect([key, why]).toEqual([key, []])
    }
  })


  it('keeps every email short, plain and free of em or en dashes', () => {
    for (const step of all) {
      expect(words(step.body)).toBeLessThanOrEqual(90)
      expect(step.body + step.subject).not.toMatch(/[–—]/)
      expect(step.body).not.toMatch(/https?:\/\//)
    }
  })

  it('sends no booking link and asks one question in every first email', () => {
    for (const seq of Object.values(FOUNDER_SEQUENCES)) {
      const first = seq.steps[0]
      expect(first.day).toBe(0)
      expect(first.replyInThread).toBe(false)
      expect(first.body).not.toContain('{{call_link}}')
      expect(first.subject.toLowerCase().startsWith('re:')).toBe(false)
      expect((first.body.match(/\?/g) ?? []).length).toBe(1)
    }
  })

  it('runs four touches over 14 days, follow-ups in the same thread', () => {
    for (const [key, seq] of Object.entries(FOUNDER_SEQUENCES)) {
      // EMAIL-125: the private preview note was written for the two-touch cap (owner 2026-12-10): a note and one nudge.
      expect(seq.steps.map((s) => s.day)).toEqual(key === 'private_preview' ? [0, 3] : [0, 3, 7, 14])
      expect(seq.steps.slice(1).every((s) => s.replyInThread)).toBe(true)
    }
  })

  it('picks the sequence from how we found the person', () => {
    expect(founderSequenceForSource('found_event')).toBe('listed_event')
    expect(founderSequenceForSource('business_card')).toBe('met')
    expect(founderSequenceForSource('referral')).toBe('met')
    expect(founderSequenceForSource('flowweb')).toBe('come_host')
    expect(founderSequenceForSource(null)).toBe('come_host')
  })

  it('sends a place that hosts the venue note, never the creator note', () => {
    expect(founderSequenceForSource('flowweb', { notes: 'Hunt: Businesses that host the community' })).toBe('venue')
    expect(founderSequenceForSource('flowweb', { notes: 'hunt: Venues and series hosts' })).toBe('venue')
    expect(founderSequenceForSource('flowweb', { title: 'Baba Coffee' })).toBe('venue')
    expect(founderSequenceForSource('flowweb', { notes: 'Organization: Pizza Port Brewing' })).toBe('venue')
    expect(founderSequenceForSource('flowweb', { title: 'Sunday Breathwork Circle' })).toBe('come_host')
    expect(founderSequenceForSource('found_event', { title: 'Vinyl night at Baba Coffee' })).toBe('listed_event')
    expect(FOUNDER_SEQUENCES.venue.steps[0].body.toLowerCase()).not.toContain('creator')
  })

  it('tells an organizer their private draft is private, theirs to publish, and goes away by itself (EMAIL-125)', () => {
    expect(founderSequenceForSource('flowweb', { privateDraft: true })).toBe('private_preview')
    expect(founderSequenceForSource('found_event', { privateDraft: true })).toBe('private_preview')
    expect(founderSequenceForSource('flowweb', { title: 'Baba Coffee', privateDraft: false })).toBe('venue')
    const [first, nudge] = FOUNDER_SEQUENCES.private_preview.steps
    expect(first.body).toContain('private draft')
    expect(first.body).toContain('Only you can see it')
    expect(first.body).toContain('Nothing goes up unless you press Publish')
    expect(first.body).toContain('deletes itself')
    expect(first.body).toContain('{{claim_link}}')
    expect(nudge.body).toContain('{{claim_link}}')
    // LIVE-3252: never "I put your X on it" or "we listed it": nothing is up.
    for (const step of FOUNDER_SEQUENCES.private_preview.steps) {
      expect(step.body).not.toMatch(/\bput your\b|\blisted\b|is (now )?(up|live)\b/i)
    }
  })

  it('says the beta is open now, never that it is coming (owner 2026-12-04: "we are in open Beta now")', () => {
    for (const seq of Object.values(FOUNDER_SEQUENCES)) {
      for (const step of seq.steps) {
        expect(`${step.subject}\n${step.body}`).not.toMatch(/beta launching|launching soon|coming soon|wait ?list|opens on|opening on|dec(ember)? 8/i)
      }
    }
    for (const key of ['come_host', 'met', 'venue'] as const) {
      expect(FOUNDER_SEQUENCES[key].steps[0].body).toContain('the beta is open now')
    }
  })

  it('never mentions money: no free, prices, trials or deadlines (owner ruling 2026-12-02)', () => {
    for (const seq of Object.values(FOUNDER_SEQUENCES)) {
      for (const step of seq.steps) {
        expect(`${step.subject}\n${step.body}`).not.toMatch(/free|\$|price|trial|discount|january|jan 31|founding/i)
      }
    }
  })
})

// LIVE-2938: the sequences as stored rows, and the two walkthrough follow-ups.
describe('founder sequence seeds', () => {
  it('turns days after the first email into hours after the step before', () => {
    const seeds = founderSequenceSeeds()
    expect(seeds.map((s) => s.key).sort()).toEqual(['come_host', 'listed_event', 'met', 'private_preview', 'venue'])
    for (const seed of seeds) {
      expect(seed.name).toBe(FOUNDER_SEQUENCES[seed.key].name)
      if (seed.key === 'private_preview') {
        expect(seed.steps.map((s) => s.delayHours)).toEqual([0, 72])
        expect(seed.steps.map((s) => s.replyInThread)).toEqual([false, true])
        continue
      }
      expect(seed.steps.map((s) => s.delayHours)).toEqual([0, 72, 96, 168])
      expect(seed.steps.map((s) => s.stepOrder)).toEqual([1, 2, 3, 4])
      expect(seed.steps.map((s) => s.replyInThread)).toEqual([false, true, true, true])
    }
  })

  it('gives every step a subject so the step editor can save it', () => {
    for (const seed of founderSequenceSeeds()) {
      for (const step of seed.steps) expect(step.subject).toBe(seed.steps[0].subject)
    }
  })
})

const H = 3_600_000
const NOW = Date.parse('2026-12-03T18:00:00Z')
const iso = (ms: number) => new Date(ms).toISOString()

describe('walkthrough follow-ups', () => {
  it('writes both notes plain, short, signed Daniel, with the rebook link and no em dashes', () => {
    for (const kind of ['nudge', 'missed'] as const) {
      const m = walkthroughFollowupEmail(kind, { name: 'Maya Lopez', rebookUrl: 'https://x.test/book' })
      expect(m.body.startsWith('Hey Maya,')).toBe(true)
      expect(m.body).toContain('https://x.test/book')
      expect(m.body.trim().endsWith('Daniel Tyack\nFounder, Frequency\nfrequencylocal.com')).toBe(true)
      expect(m.body + m.subject).not.toMatch(/[–—]/)
      expect(words(m.body)).toBeLessThanOrEqual(60)
      expect(`${m.subject}\n${m.body}`).not.toMatch(/free|\$|price|trial|discount|january|jan 31|founding/i)
    }
    expect(walkthroughFollowupEmail('nudge', { name: null, rebookUrl: 'u' }).body).toContain(
      'Looks like you picked a time. Tap the link in the confirm email to lock it in.',
    )
    expect(walkthroughFollowupEmail('missed', { name: 'a@b.co', rebookUrl: 'u' }).body.startsWith('Hey there,')).toBe(true)
  })

  const hold = { id: 'h1', status: 'pending', startsAt: iso(NOW + 24 * H), endsAt: iso(NOW + 24.2 * H), createdAt: iso(NOW - 2 * H), guestConfirmedAt: null }

  it('nudges an unconfirmed hold whose time is still ahead, and nothing else', () => {
    expect(walkthroughNudgeSkip({ hold, others: [hold], now: NOW })).toBeNull()
    expect(walkthroughNudgeSkip({ hold: { ...hold, status: 'cancelled' }, others: [], now: NOW })).toBeNull()
    expect(walkthroughNudgeSkip({ hold: { ...hold, status: 'confirmed' }, others: [], now: NOW })).toBe('confirmed')
    expect(walkthroughNudgeSkip({ hold: { ...hold, startsAt: iso(NOW - H) }, others: [], now: NOW })).toBe('slot_passed')
    const later = { ...hold, id: 'h2', createdAt: iso(NOW - H) }
    expect(walkthroughNudgeSkip({ hold, others: [later], now: NOW })).toBe('picked_again')
    const confirmedAhead = { ...hold, id: 'h0', status: 'confirmed', createdAt: iso(NOW - 48 * H) }
    expect(walkthroughNudgeSkip({ hold, others: [confirmedAhead], now: NOW })).toBe('picked_again')
  })

  it('sends the missed note only the same day, once it is over', () => {
    const b = { id: 'b1', status: 'confirmed', startsAt: iso(NOW - 2 * H), endsAt: iso(NOW - 1.8 * H) }
    expect(walkthroughMissedSkip({ booking: b, now: NOW })).toBeNull()
    expect(walkthroughMissedSkip({ booking: { ...b, status: 'cancelled' }, now: NOW })).toBe('not_confirmed')
    expect(walkthroughMissedSkip({ booking: { ...b, endsAt: iso(NOW + H) }, now: NOW })).toBe('not_over')
    expect(walkthroughMissedSkip({ booking: { ...b, startsAt: iso(NOW - 30 * H) }, now: NOW })).toBe('stale')
  })

  it('stamps a once-only marker and keeps the rest of meta', () => {
    const key = walkthroughFollowupKey('nudge', 'h1')
    expect(walkthroughFollowupSent({}, key)).toBe(false)
    const meta = withWalkthroughFollowupSent({ concierge: { status: 'active' } }, key, iso(NOW))
    expect(meta.concierge).toEqual({ status: 'active' })
    expect(walkthroughFollowupSent(meta, key)).toBe(true)
    expect(walkthroughFollowupSent(meta, walkthroughFollowupKey('missed', 'h1'))).toBe(false)
  })
})
