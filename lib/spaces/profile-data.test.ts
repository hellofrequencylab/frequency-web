import { describe, it, expect } from 'vitest'
import {
  readProfileData,
  withProfileData,
  mergeField,
  formatServicePrice,
  formatServiceDuration,
  formatServiceDeposit,
  formatServicePackage,
  isServiceListed,
  spaceKind,
  spaceSubject,
  spaceKindPillLabel,
  SPACE_SOCIAL_PLATFORMS,
} from './profile-data'

describe('readProfileData', () => {
  it('returns empty for a missing / malformed blob', () => {
    expect(readProfileData(undefined)).toEqual({})
    expect(readProfileData({})).toEqual({})
    expect(readProfileData({ profileData: 'nope' })).toEqual({})
    expect(readProfileData({ profileData: [] })).toEqual({})
  })

  it('reads + trims the known business fields, dropping empties', () => {
    const data = readProfileData({
      profileData: {
        address: '  12 Main St  ',
        hours: 'Mon-Fri 9-5',
        phone: '555-1000',
        email: 'hi@x.co',
        website: 'https://x.co',
        rating: '4.8',
        ratingCount: '126 reviews',
        about: 'Our story.',
        unknownKey: 'ignored',
        phoneBlank: '   ',
      },
    })
    expect(data).toEqual({
      address: '12 Main St',
      hours: 'Mon-Fri 9-5',
      phone: '555-1000',
      email: 'hi@x.co',
      website: 'https://x.co',
      rating: '4.8',
      ratingCount: '126 reviews',
      about: 'Our story.',
    })
  })

  it('keeps offerings with a title, drops blurb-only / empty rows, and trims', () => {
    const data = readProfileData({
      profileData: {
        offerings: [
          { title: '  Coaching  ', blurb: '  60 min  ' },
          { title: 'Workshop' }, // blurb optional
          { blurb: 'no title' }, // dropped
          { title: '   ' }, // dropped
        ],
      },
    })
    expect(data.offerings).toEqual([
      { title: 'Coaching', blurb: '60 min' },
      { title: 'Workshop' },
    ])
  })

  it('parses the full service pricing + visibility fields, coercing fail-safe', () => {
    const data = readProfileData({
      profileData: {
        offerings: [
          {
            title: 'Deep tissue session',
            blurb: 'One hour',
            price: '120', // numeric string -> coerced
            currency: 'usd', // -> uppercased
            priceModel: 'from',
            durationMinutes: 60.4, // -> rounded
            deposit: 40,
            recurring: 'monthly',
            packageCount: 6,
            slidingScaleMin: 40,
            slidingScaleMax: 80,
            visibility: 'listed',
          },
          {
            title: 'Garbage fields dropped',
            price: -5, // negative -> dropped
            currency: 'dollars', // invalid code -> dropped
            priceModel: 'barter', // unknown enum -> dropped
            recurring: 'daily', // unknown enum -> dropped
            visibility: 'secret', // unknown enum -> dropped
          },
        ],
      },
    })
    expect(data.offerings).toEqual([
      {
        title: 'Deep tissue session',
        blurb: 'One hour',
        price: 120,
        currency: 'USD',
        priceModel: 'from',
        durationMinutes: 60,
        deposit: 40,
        recurring: 'monthly',
        packageCount: 6,
        slidingScaleMin: 40,
        slidingScaleMax: 80,
        visibility: 'listed',
      },
      // Every malformed field dropped; only the title survives.
      { title: 'Garbage fields dropped' },
    ])
  })

  it('keeps only valid, known-platform socials with a url', () => {
    const data = readProfileData({
      profileData: {
        socials: [
          { platform: 'LinkedIn', url: 'https://linkedin.com/x' }, // normalized to lowercase
          { platform: 'facebook', url: '' }, // no url -> dropped
          { platform: 'myspace', url: 'https://myspace.com/x' }, // unknown -> dropped
          { url: 'https://no-platform.co' }, // no platform -> dropped
        ],
      },
    })
    expect(data.socials).toEqual([{ platform: 'linkedin', url: 'https://linkedin.com/x' }])
  })

  it('normalizes socials to the ONE canonical order regardless of saved order', () => {
    const data = readProfileData({
      profileData: {
        socials: [
          { platform: 'spotify', url: 'https://open.spotify.com/x' },
          { platform: 'instagram', url: 'https://instagram.com/x' },
          { platform: 'substack', url: 'https://x.substack.com' },
          { platform: 'x', url: 'https://x.com/x' },
        ],
      },
    })
    // Instagram → Substack → X → Spotify, per SPACE_SOCIAL_PLATFORMS.
    expect((data.socials ?? []).map((s) => s.platform)).toEqual(['instagram', 'substack', 'x', 'spotify'])
  })

  it('accepts the added platforms (substack, threads) as known', () => {
    const keys = SPACE_SOCIAL_PLATFORMS.map((p) => p.key)
    expect(keys).toEqual([
      'instagram', 'tiktok', 'substack', 'threads', 'facebook', 'youtube',
      'x', 'linkedin', 'google', 'yelp', 'insighttimer', 'spotify',
    ])
    const data = readProfileData({ profileData: { socials: [{ platform: 'threads', url: 'https://threads.net/x' }] } })
    expect(data.socials).toEqual([{ platform: 'threads', url: 'https://threads.net/x' }])
  })

  it('reads + trims the custom kind pill-name override, dropping blanks', () => {
    expect(readProfileData({ profileData: { categoryLabel: '  Nadia’s Corner  ' } }).categoryLabel).toBe('Nadia’s Corner')
    expect(readProfileData({ profileData: { categoryLabel: '   ' } }).categoryLabel).toBeUndefined()
  })
})

// ── The two ADR-887 axes: SUBJECT (shared vocabulary) + KIND (Space-only shape) ─────────────────────

describe('readProfileData: subject + kind (ADR-887)', () => {
  it('reads the canonical kind key', () => {
    expect(readProfileData({ profileData: { kind: 'studio' } }).kind).toBe('studio')
  })

  it('FALLS BACK to the legacy category key when kind is absent (read compatibility)', () => {
    expect(readProfileData({ profileData: { category: 'maker' } }).kind).toBe('maker')
  })

  it('prefers kind over a lingering legacy category when both exist', () => {
    expect(readProfileData({ profileData: { kind: 'venue', category: 'maker' } }).kind).toBe('venue')
  })

  it('preserves an OFF-LIST subject / kind verbatim (ADR-879: never silently rewritten)', () => {
    const data = readProfileData({ profileData: { subject: 'astral-projection', kind: 'food-truck' } })
    expect(data.subject).toBe('astral-projection')
    expect(data.kind).toBe('food-truck')
  })

  it('trims, bounds, and drops empty / non-string subject + kind (totality on junk jsonb)', () => {
    expect(readProfileData({ profileData: { subject: '  meditation  ' } }).subject).toBe('meditation')
    expect(readProfileData({ profileData: { subject: '   ', kind: '' } })).toEqual({})
    expect(readProfileData({ profileData: { subject: 42, kind: { nested: true }, category: ['x'] } })).toEqual({})
    expect(readProfileData({ profileData: { subject: 'x'.repeat(200) } }).subject).toHaveLength(60)
    expect(readProfileData({ profileData: null })).toEqual({})
    expect(readProfileData('garbage')).toEqual({})
  })
})

describe('spaceKind (total reader, legacy fallback, business default)', () => {
  it('resolves the canonical key, the legacy key, and defaults to business', () => {
    expect(spaceKind({ preferences: { profileData: { kind: 'coach' } } })).toBe('coach')
    expect(spaceKind({ preferences: { profileData: { category: 'studio' } } })).toBe('studio') // pre-migration row
    expect(spaceKind({ preferences: { profileData: {} } })).toBe('business')
    expect(spaceKind({ preferences: {} })).toBe('business')
    expect(spaceKind(null)).toBe('business')
    expect(spaceKind(undefined)).toBe('business')
  })

  it('coerces an off-list stored value to business (the pill keeps the raw text separately)', () => {
    expect(spaceKind({ preferences: { profileData: { kind: 'food-truck' } } })).toBe('business')
  })
})

describe('spaceSubject (shared vocabulary resolver)', () => {
  it('resolves an on-list subject to its SubjectChoice', () => {
    const subject = spaceSubject({ preferences: { profileData: { subject: 'meditation' } } })
    expect(subject?.key).toBe('meditation')
    expect(subject?.label).toBe('Meditation / Breathwork')
  })

  it('is undefined for unset / off-list / junk (no default subject)', () => {
    expect(spaceSubject({ preferences: { profileData: {} } })).toBeUndefined()
    expect(spaceSubject({ preferences: { profileData: { subject: 'astral-projection' } } })).toBeUndefined()
    expect(spaceSubject({ preferences: 'junk' })).toBeUndefined()
    expect(spaceSubject(null)).toBeUndefined()
  })

  it('never resolves a KIND key as a subject (the axes stay separate)', () => {
    expect(spaceSubject({ preferences: { profileData: { subject: 'studio' } } })).toBeUndefined()
  })
})

describe('spaceKindPillLabel (custom override, off-list text, sensible default)', () => {
  it('shows the override when set, else the kind label', () => {
    // Override present → the custom name, kind kept for taxonomy.
    expect(spaceKindPillLabel({ preferences: { profileData: { kind: 'maker', categoryLabel: 'Nadia’s Corner' } } }))
      .toBe('Nadia’s Corner')
    // No override → the kind's own label, whether stored on the new or the legacy key.
    expect(spaceKindPillLabel({ preferences: { profileData: { kind: 'studio' } } })).toBe('Studios')
    expect(spaceKindPillLabel({ preferences: { profileData: { category: 'studio' } } })).toBe('Studios')
    expect(spaceKindPillLabel({ preferences: { profileData: { kind: 'coach' } } })).toBe('Guides / Coaches')
    // Unset everything → the default kind label (the 10 Spaces with neither value set read Business).
    expect(spaceKindPillLabel({ preferences: {} })).toBe('Business')
    expect(spaceKindPillLabel(null)).toBe('Business')
  })

  it('keeps an off-list kind’s own text (ADR-879: the label keeps its words)', () => {
    expect(spaceKindPillLabel({ preferences: { profileData: { kind: 'Herbal apothecary' } } })).toBe('Herbal apothecary')
  })
})

describe('withProfileData: subject + kind round-trip (write-time migration)', () => {
  it('persists subject + kind and clears them with a blank patch', () => {
    const next = withProfileData({}, { subject: 'gardening', kind: 'maker' })
    expect(readProfileData(next)).toEqual({ subject: 'gardening', kind: 'maker' })
    const cleared = withProfileData(next, { subject: '', kind: '' })
    expect('profileData' in cleared).toBe(false)
  })

  it('migrates a legacy category blob onto kind on ANY save (and never resurrects it)', () => {
    const prefs = { profileData: { category: 'studio', address: 'Old' } }
    const next = withProfileData(prefs, { address: 'New' })
    const stored = (next as { profileData: Record<string, unknown> }).profileData
    expect(stored.kind).toBe('studio') // moved onto the canonical key
    expect('category' in stored).toBe(false) // legacy key retired by the round-trip
    expect(readProfileData(next)).toEqual({ kind: 'studio', address: 'New' })
  })
})

describe('withProfileData', () => {
  it('merges a patch, normalizes, and is immutable', () => {
    const prefs = { coverSize: 'hero', profileData: { address: 'Old', phone: '555' } }
    const next = withProfileData(prefs, { address: 'New' })
    expect(readProfileData(next)).toEqual({ address: 'New', phone: '555' })
    // sibling preferences keys are preserved
    expect((next as { coverSize?: string }).coverSize).toBe('hero')
    // input untouched
    expect(prefs.profileData.address).toBe('Old')
  })

  it('drops the profileData node entirely when everything is cleared', () => {
    const prefs = { profileData: { address: 'Old' }, coverSize: 'header' }
    const next = withProfileData(prefs, { address: '' })
    expect('profileData' in next).toBe(false)
    expect((next as { coverSize?: string }).coverSize).toBe('header')
  })
})

describe('formatServicePrice', () => {
  it('formats a plain fixed price', () => {
    expect(formatServicePrice({ title: 'x', price: 120 })).toBe('$120')
    expect(formatServicePrice({ title: 'x', price: 79.5 })).toBe('$79.50')
  })
  it('prefixes a "from" price', () => {
    expect(formatServicePrice({ title: 'x', price: 80, priceModel: 'from' })).toBe('from $80')
  })
  it('adds a recurring cadence suffix', () => {
    expect(formatServicePrice({ title: 'x', price: 60, recurring: 'monthly' })).toBe('$60/mo')
    expect(formatServicePrice({ title: 'x', price: 25, recurring: 'weekly' })).toBe('$25/wk')
    expect(formatServicePrice({ title: 'x', price: 25, recurring: 'once' })).toBe('$25')
  })
  it('formats a sliding-scale range (no em dash)', () => {
    const label = formatServicePrice({ title: 'x', slidingScaleMin: 40, slidingScaleMax: 80 })
    expect(label).toBe('$40-$80 sliding scale')
    expect(label).not.toContain('—') // never an em dash
  })
  it('handles free + contact models', () => {
    expect(formatServicePrice({ title: 'x', priceModel: 'free' })).toBe('Free')
    expect(formatServicePrice({ title: 'x', priceModel: 'contact' })).toBe('Contact for pricing')
  })
  it('respects a non-USD currency code', () => {
    expect(formatServicePrice({ title: 'x', price: 50, currency: 'EUR' })).toBe('€50')
  })
  it('returns null when there is no pricing signal', () => {
    expect(formatServicePrice({ title: 'x' })).toBeNull()
    expect(formatServicePrice({ title: 'x', blurb: 'no price' })).toBeNull()
  })
})

describe('service meta helpers', () => {
  it('formats duration in hours + minutes', () => {
    expect(formatServiceDuration(45)).toBe('45 min')
    expect(formatServiceDuration(60)).toBe('1 hr')
    expect(formatServiceDuration(90)).toBe('1 hr 30 min')
    expect(formatServiceDuration(undefined)).toBeNull()
    expect(formatServiceDuration(0)).toBeNull()
  })
  it('formats a deposit + package, or null when unset', () => {
    expect(formatServiceDeposit({ title: 'x', deposit: 40 })).toBe('$40 deposit to book')
    expect(formatServiceDeposit({ title: 'x' })).toBeNull()
    expect(formatServicePackage({ title: 'x', packageCount: 6 })).toBe('6-session package')
    expect(formatServicePackage({ title: 'x', packageCount: 1 })).toBeNull()
    expect(formatServicePackage({ title: 'x' })).toBeNull()
  })
  it('treats unset / listed as public and private as hidden', () => {
    expect(isServiceListed({ title: 'x' })).toBe(true)
    expect(isServiceListed({ title: 'x', visibility: 'listed' })).toBe(true)
    expect(isServiceListed({ title: 'x', visibility: 'private' })).toBe(false)
  })
})

describe('mergeField (single source of truth)', () => {
  it('prefers the CENTRAL value over the block prop', () => {
    expect(mergeField('block address', 'central address')).toBe('central address')
  })
  it('falls back to the block prop only when central is empty', () => {
    expect(mergeField('block address', '')).toBe('block address')
    expect(mergeField('block address', undefined)).toBe('block address')
    expect(mergeField('block address', '   ')).toBe('block address')
  })
  it('is undefined when neither is set', () => {
    expect(mergeField('', undefined)).toBeUndefined()
    expect(mergeField(undefined, undefined)).toBeUndefined()
  })
})

describe('offerings menu layout (many services)', () => {
  it('keeps big cards for short lists and switches to the menu at six', async () => {
    const { offeringsLayout, OFFERINGS_MENU_AT } = await import('./profile-data')
    expect(OFFERINGS_MENU_AT).toBe(6)
    expect(offeringsLayout(5)).toBe('cards')
    expect(offeringsLayout(6)).toBe('menu')
    expect(offeringsLayout(16)).toBe('menu')
  })

  it('groups by group name in first-seen order, case-insensitively, with a More bucket', async () => {
    const { groupOfferings } = await import('./profile-data')
    const groups = groupOfferings([
      { title: 'Cut', group: 'Hair' },
      { title: 'Massage', group: 'Healing' },
      { title: 'Color', group: 'hair' },
      { title: 'Rental' },
    ])
    expect(groups.map((g) => [g.label, g.key, g.items.map((i) => i.title)])).toEqual([
      ['Hair', 'hair', ['Cut', 'Color']],
      ['Healing', 'healing', ['Massage']],
      ['More', 'more', ['Rental']],
    ])
  })

  it('returns one unlabeled bucket when nothing is grouped', async () => {
    const { groupOfferings } = await import('./profile-data')
    const groups = groupOfferings<{ title: string; group?: string }>([{ title: 'A' }, { title: 'B' }])
    expect(groups).toHaveLength(1)
    expect(groups[0].label).toBeNull()
  })

  it('parses and bounds an offering group', async () => {
    const p = readProfileData({ profileData: { offerings: [{ title: 'Cut', group: '  Hair  ' }, { title: 'X', group: 7 }] } })
    expect(p.offerings?.[0].group).toBe('Hair')
    expect(p.offerings?.[1].group).toBeUndefined()
  })
})
