import { describe, expect, it } from 'vitest'
import { evaluate, isDatacenterTown, p75, type GaDay } from './rules'

const day = (i: number, sessions: number, engaged = Math.round(sessions / 2), keyEvents = 1): GaDay => ({ date: `202612${String(i).padStart(2, '0')}`, sessions, engagedSessions: engaged, keyEvents })
const ga = (days: GaDay[], extra: Partial<NonNullable<Parameters<typeof evaluate>[0]['ga']>> = {}) => ({ ga: { days, cities: [], ads: [], keyEventsByName: [], ...extra } })
const NOW = new Date('2026-12-10T12:30:00Z')

describe('site watch rules', () => {
  it('flags a bot-shaped traffic spike as info and a real one as warn', () => {
    const base = Array.from({ length: 14 }, (_, i) => day(i + 1, 20))
    const bots = evaluate(ga([...base, day(15, 400, 10)]), NOW).find((f) => f.kind === 'ga.traffic_spike')
    expect(bots?.severity).toBe('info')
    const real = evaluate(ga([...base, day(15, 200, 120)]), NOW).find((f) => f.kind === 'ga.traffic_spike')
    expect(real?.severity).toBe('warn')
    expect(evaluate(ga([...base, day(15, 40)]), NOW).some((f) => f.kind === 'ga.traffic_spike')).toBe(false)
    // 2026-12-09 shape: 161 sessions at 14% engaged against a ~35% norm is crawler traffic, not a real wave.
    const normal = Array.from({ length: 14 }, (_, i) => day(i + 1, 33, 11))
    expect(evaluate(ga([...normal, day(15, 161, 22)]), NOW).find((f) => f.kind === 'ga.traffic_spike')?.severity).toBe('info')
  })

  it('calls a zero day critical only when the site normally has traffic', () => {
    const base = Array.from({ length: 14 }, (_, i) => day(i + 1, 20))
    expect(evaluate(ga([...base, day(15, 0, 0, 0)]), NOW)[0]).toMatchObject({ kind: 'ga.no_data', severity: 'critical' })
  })

  it('flags a key event that fell by more than half against its weekly baseline', () => {
    const f = evaluate(ga([], { keyEventsByName: [{ name: 'sign_up', last7: 1, prior21: 30 }, { name: 'purchase', last7: 0, prior21: 2 }] }), NOW)
    expect(f.map((x) => x.fingerprint)).toEqual(['ga:key-drop:sign_up'])
  })

  it('estimates the datacenter share of users', () => {
    const f = evaluate(ga([], { cities: [{ city: 'Boardman', users: 30, engagedSessions: 0 }, { city: 'San Diego', users: 10, engagedSessions: 6 }] }), NOW)
    expect(f[0]).toMatchObject({ kind: 'ga.bot_share', severity: 'info' })
    expect(isDatacenterTown('boydton')).toBe(true)
    expect(isDatacenterTown('Escondido')).toBe(false)
    expect(isDatacenterTown(null)).toBe(false)
  })

  it('flags Ads spend with no key events', () => {
    const f = evaluate(ga([], { ads: [{ campaign: 'Hosts', cost: 60, clicks: 80, keyEvents: 0 }] }), NOW)
    expect(f[0].kind).toBe('ads.no_conversions')
    expect(evaluate(ga([], { ads: [{ campaign: 'Hosts', cost: 60, clicks: 80, keyEvents: 2 }] }), NOW)).toEqual([])
  })

  it('asks for a sitemap resubmit on errors or a stale read', () => {
    const f = evaluate({ gsc: { days: [], sitemaps: [
      { path: 'https://frequencylocal.com/sitemap.xml', errors: 2, warnings: 0, lastDownloaded: '2026-12-09T00:00:00Z', isPending: false },
      { path: 'https://frequencylocal.com/other-sitemap.xml', errors: 0, warnings: 0, lastDownloaded: '2026-11-01T00:00:00Z', isPending: false },
    ] } }, NOW)
    expect(f.map((x) => [x.kind, x.autoFix])).toEqual([['gsc.sitemap_errors', 'resubmit_sitemap'], ['gsc.sitemap_stale', 'resubmit_sitemap']])
  })

  it('flags a search clicks drop only above a meaningful baseline', () => {
    const days = Array.from({ length: 28 }, (_, i) => ({ date: `d${String(i).padStart(2, '0')}`, clicks: i < 21 ? 5 : 1, impressions: 50 }))
    expect(evaluate({ gsc: { days, sitemaps: [] } }, NOW).map((f) => f.kind)).toEqual(['gsc.clicks_drop'])
  })

  it('reads poor and regressed vitals with enough samples', () => {
    const f = evaluate({ vitals: [
      { path: '/events', metric: 'LCP', samples: 40, p75: 5200, priorP75: 2400 },
      { path: '/pricing', metric: 'INP', samples: 30, p75: 350, priorP75: 150 },
      { path: '/about', metric: 'LCP', samples: 5, p75: 9000, priorP75: null },
    ] }, NOW)
    expect(f.map((x) => x.kind)).toEqual(['vitals.poor', 'vitals.regression'])
  })

  it('grades email, payments, crons, queue, sign-ups and probes', () => {
    const f = evaluate({
      email: { sent: 500, bounced: 30, complained: 1, delayed: 5 },
      payments: { failed: 2, disputes: 1 },
      crons: [{ job: 'indexnow', state: 'stale', ageMin: 3000, windowMin: 1500 }, { job: 'nurture', state: 'fresh', ageMin: 3, windowMin: 30 }],
      queue: { lagMinutes: 40 },
      signups: { last3d: 0, prior14d: 20 },
      probes: [{ url: '/', status: 200, ms: 300, missingHeaders: ['content-security-policy'] }, { url: '/events', status: 500, ms: 100, missingHeaders: [] }],
    }, NOW)
    const kinds = f.map((x) => x.kind)
    expect(new Set(f.filter((x) => x.severity === 'critical').map((x) => x.kind))).toEqual(new Set(['email.bounce_rate', 'email.complaints', 'uptime.down', 'queue.lag', 'signups.stopped', 'stripe.dispute']))
    expect(f.find((x) => x.kind === 'cron.stale')).toMatchObject({ severity: 'info', autoFix: 'indexnow_ping' })
    expect(kinds).toContain('security.headers')
    expect(kinds).toContain('stripe.failed_payments')
    expect(f.every((x, i) => i === 0 || ({ critical: 0, warn: 1, info: 2 })[f[i - 1].severity] <= ({ critical: 0, warn: 1, info: 2 })[x.severity])).toBe(true)
  })

  it('stays quiet on a healthy day', () => {
    expect(evaluate({ email: { sent: 500, bounced: 2, complained: 0, delayed: 3 }, payments: { failed: 0, disputes: 0 }, queue: { lagMinutes: 0 }, signups: { last3d: 4, prior14d: 20 } }, NOW)).toEqual([])
  })

  it('flags a changed AI-search guidance page for review (HYG-264)', () => {
    const f = evaluate({ guidance: [
      { id: 'google_ai_features', url: 'https://developers.google.com/x', reviewRequired: true, lastSuccess: '2026-12-10T16:09:32Z' },
      { id: 'bing_ai_visibility', url: 'https://blogs.bing.com/y', reviewRequired: false, lastSuccess: '2026-12-10T16:09:33Z' },
    ] }, NOW)
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ fingerprint: 'guidance:review:google_ai_features', kind: 'guidance.review', severity: 'info' })
  })

  it('takes the nearest-rank p75', () => {
    expect(p75([1, 2, 3, 4])).toBe(3)
    expect(p75([])).toBe(0)
  })
  it('checks Google receives the conversions the site records (HYG-268)', () => {
    const conv = [
      { label: 'RSVPs', ga: 'event_rsvp', last7: 5 },
      { label: 'leads', ga: 'generate_lead', last7: 11 },
      { label: 'sign-ups', ga: 'sign_up', last7: 9 },
      { label: 'purchases', ga: 'purchase', last7: 1 },
    ]
    const keys = [{ name: 'generate_lead', last7: 2, prior21: 15 }, { name: 'sign_up', last7: 6, prior21: 7 }]
    const f = evaluate({ ...ga([], { keyEventsByName: keys }), conversions: conv }, NOW).filter((x) => x.kind.startsWith('tracking.'))
    expect(f.map((x) => [x.fingerprint, x.severity])).toEqual([['tracking:missing:event_rsvp', 'warn'], ['tracking:gap:generate_lead', 'info']])
    // No GA read, no judgement.
    expect(evaluate({ conversions: conv }, NOW).some((x) => x.kind.startsWith('tracking.'))).toBe(false)
  })
})
