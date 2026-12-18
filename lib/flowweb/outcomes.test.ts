import { describe, expect, it } from 'vitest'
import { claimTokenOf, computeOutcomes, computeOutreachOutcomes, parseOutcomesRequest } from './outcomes'

const tagged = (campaign: string, content: string | null) => ({
  funnel: { utm_source: 'flowweb', utm_medium: 'founder_email', utm_campaign: campaign, utm_content: content, src: 'event_listings' },
})

describe('computeOutcomes', () => {
  it('counts leads, members, hosts and paid per campaign and draft', () => {
    const rows = computeOutcomes({
      leads: [{ meta: tagged('hnt_a', 'd-1') }, { meta: tagged('hnt_a', 'd-2') }, { meta: { funnel: { utm_source: 'google', utm_campaign: 'x' } } }, { meta: null }],
      members: [
        { id: 'p1', meta: tagged('hnt_a', 'd-1'), membership_tier: 'crew' },
        { id: 'p2', meta: tagged('hnt_a', 'd-1'), membership_tier: 'free' },
      ],
      hostIds: new Set(['p2']),
    })
    expect(rows).toEqual([
      { campaign: 'hnt_a', content: 'd-1', medium: 'founder_email', src: 'event_listings', leads: 1, members: 2, hosts: 1, paid: 1 },
      { campaign: 'hnt_a', content: 'd-2', medium: 'founder_email', src: 'event_listings', leads: 1, members: 0, hosts: 0, paid: 0 },
    ])
  })
})

describe('parseOutcomesRequest', () => {
  const now = new Date('2026-11-10T00:00:00Z')
  it('defaults to 90 days', () => {
    const r = parseOutcomesRequest({}, now)
    expect('since' in r && r.since.toISOString()).toBe('2026-08-12T00:00:00.000Z')
  })
  it('refuses a future, malformed or too-old since', () => {
    expect(parseOutcomesRequest({ since: '2027-01-01' }, now)).toHaveProperty('error')
    expect(parseOutcomesRequest({ since: 'soon' }, now)).toHaveProperty('error')
    expect(parseOutcomesRequest({ since: '2025-01-01' }, now)).toHaveProperty('error')
    expect(parseOutcomesRequest('x', now)).toHaveProperty('error')
  })
})

describe('computeOutreachOutcomes (EMAIL-127)', () => {
  const E1 = 'aaaaaaaa-1111-4222-8333-944445555666'
  const E2 = 'bbbbbbbb-1111-4222-8333-944445555666'
  const sent = '2026-12-10T17:00:00.000Z'
  const later = (min: number) => new Date(Date.parse(sent) + min * 60_000).toISOString()
  const codes = [
    { id: 'c1', slug: 's1', title: `Outreach ${E1} step 1 claim`, source_tag: 'outreach-abcd1234', created_at: sent },
    { id: 'c2', slug: 's2', title: `Outreach ${E1} step 1 call`, source_tag: 'outreach-abcd1234', created_at: sent },
    { id: 'c3', slug: 's3', title: `Outreach ${E2} step 2 call`, source_tag: 'outreach-abcd1234', created_at: sent },
    { id: 'c4', slug: 's4', title: 'Deal email: d1 call', source_tag: 'creator-beta-dec', created_at: sent },
  ]
  const enrollments = [
    { id: E1, contact_id: 'k1', email: 'hello@shop.com', context: { claim_link: 'https://frequencylocal.com/events/claim/tok_abcdefgh' } },
    { id: E2, contact_id: 'k2', email: 'someone@gmail.com', context: {} },
  ]

  it('splits people from mail scanners and ties claims and sign-ups to the lead', () => {
    const rows = computeOutreachOutcomes({
      codes,
      enrollments,
      scans: [
        { qr_code_id: 'c1', scanned_at: later(0.5) }, // scanner
        { qr_code_id: 'c2', scanned_at: later(1) }, // scanner
        { qr_code_id: 'c1', scanned_at: later(90) }, // person
        { qr_code_id: 'c3', scanned_at: later(1) }, // scanner only
        { qr_code_id: 'c4', scanned_at: later(90) }, // not a drip link
      ],
      claimedTokens: new Set(['tok_abcdefgh']),
      signupSlugs: new Set(),
      // We wrote hello@shop.com, Mandy joined at the same custom domain. A gmail stranger never matches the gmail lead.
      memberEmails: ['mandy@shop.com', 'other@gmail.com'],
    })
    expect(rows).toEqual([
      { src: 'outreach', campaign: 'outreach-abcd1234', enrollment: E1, contact: 'k1', clicks: 1, scanner_clicks: 2, clicked: ['step1-claim'], claimed: true, signed_up: 'domain' },
      { src: 'outreach', campaign: 'outreach-abcd1234', enrollment: E2, contact: 'k2', clicks: 0, scanner_clicks: 1, clicked: [], claimed: false, signed_up: null },
    ])
  })

  it('a member who arrived through the link itself is signed up by link', () => {
    const rows = computeOutreachOutcomes({ codes, enrollments, scans: [], claimedTokens: new Set(), signupSlugs: new Set(['s3']), memberEmails: [] })
    expect(rows.find((r) => r.enrollment === E2)?.signed_up).toBe('link')
    expect(rows.find((r) => r.enrollment === E1)?.signed_up).toBeNull()
  })

  it('reads the claim token from the enrollment context', () => {
    expect(claimTokenOf({ claim_link: 'https://x.test/events/claim/tok_abcdefgh?utm_source=outreach' })).toBe('tok_abcdefgh')
    expect(claimTokenOf({ claim_link: 'https://x.test/walkthrough' })).toBeNull()
    expect(claimTokenOf(null)).toBeNull()
  })
})
