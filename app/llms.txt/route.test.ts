import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CATEGORY_LINE, CONTACT_EMAIL, SITE_URL } from '@/lib/site'
import { PLAN_STORY } from '@/lib/pricing/plan-story'

// ── /llms.txt is the paragraph answer engines quote about us ───────────────────────────────────
//
// WHY THIS TEST EXISTS. This is the third of the routes that are `public` BY HUMAN ASSERTION in
// scripts/authz-route-ledger.json while reading through the RLS-bypassing admin client (LIVE-030).
// Its ledger entry says it reads "live public counts and the operator's pricing config, all of
// which /pricing and the public pages already show. No caller identity anywhere." Two things make
// that worth pinning rather than trusting:
//
//   1. WHAT IT PUBLISHES IS AGGREGATE. Every stat is a `head: true, count: 'exact'` query — a
//      NUMBER, with no rows fetched. Dropping `head: true` is a one-word edit that still renders an
//      identical page (the route only reads `count`) while pulling every matching member row into
//      the process. So the tests below hand the handler POISONED rows alongside each count and
//      require that not one character of them reaches the output, AND that the query stayed a head
//      count. The output alone cannot tell you which of those two things is true.
//   2. IT IS DAILY-ISR AND WORLD-READABLE. Whatever this emits is cached for a day and then quoted
//      back by machines we do not control. A leak here has no reader who might notice.
//
// The third claim is structural: a fail-safe that swallows errors must still be OBSERVABLE, so the
// last block proves the degraded page is a page (200, no stats lines) and not a leaked stack trace.

const db = vi.hoisted(() => ({
  selects: [] as { table: string; columns: string; options: unknown }[],
  results: {} as Record<string, { count?: number | null; data?: unknown; error?: unknown }>,
  throwOnEveryQuery: false,
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const settle = () => {
        if (db.throwOnEveryQuery) return Promise.reject(new Error('supabase unreachable: connection refused at db.internal:5432'))
        return Promise.resolve(db.results[table] ?? { count: null, data: null, error: null })
      }
      const builder: Record<string, unknown> = {
        select(columns: string, options?: unknown) {
          db.selects.push({ table, columns, options })
          return builder
        },
        then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => settle().then(resolve, reject),
      }
      for (const chain of ['eq', 'in', 'is', 'gte', 'lte', 'order', 'limit', 'not', 'or']) {
        builder[chain] = () => builder
      }
      builder.maybeSingle = settle
      return builder
    },
  }),
}))

// The local listings (SCAN-1564) read through the sitemap's public readers, which this harness does not
// stand up; lib/seo/llms-local.test.ts covers the lines. Here: the section lands where it should.
vi.mock('@/lib/seo/llms-local', async () => {
  const { SITE_URL: origin } = await import('@/lib/site')
  return {
    localListingSection: async () => ['## This week in North County San Diego', `- [Beach cleanup](${origin}/events/x): Saturday.`, ''],
  }
})

import { GET } from './route'

const SOON = new Date(Date.now() + 7 * 24 * 3600_000).toISOString()

/** Rows nobody may ever see in a public brand summary. They ride along with each count so the test
 *  measures the ROUTE's discipline rather than the fixture's tidiness. */
const POISON = [
  { id: 'p1', display_name: 'Jane Poison', handle: 'janepoison', email: 'jane.poison@example.com' },
  { id: 'p2', display_name: 'Sam Poison', handle: 'sampoison', email: 'sam.poison@example.com' },
]
const POISON_STRINGS = ['Jane Poison', 'janepoison', 'jane.poison@example.com', 'Sam Poison', 'sampoison']

beforeEach(() => {
  db.selects.length = 0
  db.throwOnEveryQuery = false
  db.results = {
    profiles: { count: 1234, data: POISON, error: null },
    circles: { count: 56, data: POISON, error: null },
    practices: { count: 78, data: POISON, error: null },
    pillars: { count: 4, data: POISON, error: null },
    events: {
      count: 9,
      data: [
        { id: 'e1', starts_at: SOON, parent_event_id: null },
        { id: 'e2', starts_at: SOON, parent_event_id: 'e1' },
        { id: 'e3', starts_at: SOON, parent_event_id: null, title: 'Jane Poison book club' },
      ],
      error: null,
    },
    pricing_settings: { data: [], error: null },
  }
})

const body = async () => (await GET()).text()

describe('it publishes counts, and only counts', () => {
  it('states each live number', async () => {
    const out = await body()
    expect(out).toContain('## Frequency Stats')
    expect(out).toContain('Members: 1,234')
    expect(out).toContain('Live Circles: 56')
    expect(out).toContain('Practices: 78')
    expect(out).toContain('Pillars: 4')
  })

  it('withholds the people counts below the social-proof floor and says why (SCAN-662)', async () => {
    db.results.profiles = { ...db.results.profiles, count: 3 }
    const out = await body()
    expect(out).toContain('Founding stage')
    expect(out).not.toContain('Members: 3')
    expect(out).not.toContain('Live Circles:')
    expect(out).toContain('Practices: 78')
  })

  it('walks the help center by category and the live city landing pages (SCAN-662)', async () => {
    const out = await body()
    expect(out).toContain('## Help center')
    expect(out).toMatch(new RegExp(`\\]\\(${SITE_URL}/help/[a-z-]+\\): `))
    // No density city in this harness, so the section is simply absent rather than an error.
    expect(out).not.toContain('## Cities')
  })

  it('leads with quick answers in the owner-ruled words (GEO)', async () => {
    const out = await body()
    expect(out).toContain('## Quick answers')
    expect(out).toContain('### What is Frequency?')
    expect(out).toContain('### Where is Frequency available?')
    expect(out).toContain('Tips only, no platform fee (0%), plus card processing')
    // LIVE-2904 (owner 2026-12-02): the corpus names three plans, read from PLAN_STORY.ladder. This pinned the
    // free Space's fee line ('Donations and tips only, with Crew'), which left with the free Space as a rung.
    // LIVE-3812 (owner ruling 2026-12-14): read from PLAN_STORY.ladderFree, where a Space is free and Crew backs the work.
    expect(out).toContain(PLAN_STORY.ladderFree)
    expect(out).toContain('Joining is free, and it is not a plan.')
    // The line beside the plans says what the Non Profit switch does, not a fourth price (LIVE-2904 review).
    expect(out).toContain('Non Profit is a switch for verified nonprofits: it shows nonprofit prices on the plans, with no finder’s fee.')
    // The /pricing entry says the three plans once, not twice.
    const pricingEntry = out.split('\n').find((l) => l.includes(`](${SITE_URL}/pricing)`)) ?? ''
    expect(pricingEntry.split('Three cards. Member is free, always.').length - 1).toBe(1)
    expect(out).not.toContain('Donations and tips only, with Crew')
    expect(out).toContain(`[What's happening](${SITE_URL}/discover/events)`)
    // Owner approved rewriting this pin on 2026-11-18 (LIVE-2388): Default is retired and the library grew.
    expect(out).toMatch(/A library of \d+ themes, led by New World/)
    expect(out).not.toContain('Default and Bold')
    expect(out).not.toContain('Frequency and Bold')
    expect(out).not.toMatch(/every week|each week/i)
    expect(out).not.toContain('—')
  })

  it('carries the live local listings after the founding towns (SCAN-1564)', async () => {
    const out = await body()
    expect(out.indexOf('## This week in North County San Diego')).toBeGreaterThan(out.indexOf('## North County San Diego'))
  })

  it('emits not one character of the rows those queries returned', async () => {
    const out = await body()
    for (const leak of POISON_STRINGS) expect(out, leak).not.toContain(leak)
  })

  it('keeps every stat query a HEAD count, so no rows are fetched in the first place', async () => {
    await body()
    const counted = db.selects.filter((s) => ['profiles', 'circles', 'practices', 'pillars'].includes(s.table))
    expect(counted.map((s) => s.table).sort()).toEqual(['circles', 'pillars', 'practices', 'profiles'])
    for (const s of counted) {
      expect(s.columns, s.table).toBe('*')
      expect(s.options, s.table).toMatchObject({ head: true, count: 'exact' })
    }
  })

  it('counts upcoming Events as SERIES, not rows (ADR-897)', async () => {
    // Three rows, two series: e2 is a later date of e1. Publishing the row count would tell an
    // answer engine there are more gatherings than a visitor could actually show up to.
    expect(await body()).toContain('Upcoming Events: 2')
  })
})

describe('what a world-readable, day-cached file must never contain', () => {
  it('carries no email address but the published contact one', async () => {
    const emails = new Set((await body()).match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? [])
    expect([...emails]).toEqual([CONTACT_EMAIL])
  })

  it('links only to public pages, under our own origin', async () => {
    const links = [...(await body()).matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map((m) => m[1])
    expect(links.length).toBeGreaterThan(10)
    for (const href of links) {
      expect(href.startsWith(SITE_URL), href).toBe(true)
      const path = href.slice(SITE_URL.length)
      expect(/^\/(admin|manage|api|settings|dev|auth|onboarding)\b/.test(path), href).toBe(false)
    }
  })

  it('is served as plain text with a public, shared-cache header', async () => {
    const res = await GET()
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/plain')
    expect(res.headers.get('cache-control')).toContain('public')
    expect(res.headers.get('set-cookie')).toBeNull()
  })
})

describe('the fail-safe degrades to fewer facts, never to an error page', () => {
  it('still serves the summary when every read throws, with the stats block simply absent', async () => {
    db.throwOnEveryQuery = true
    const res = await GET()
    const out = await res.text()
    expect(res.status).toBe(200)
    expect(out).not.toContain('## Frequency Stats')
    expect(out).toContain('# Frequency')
    expect(out).toContain('## Key pages')
    // A swallowed error must not reappear in the body: no message, no host, no stack.
    for (const trace of ['supabase unreachable', 'db.internal', 'Error:', 'at Object.']) {
      expect(out, trace).not.toContain(trace)
    }
  })
})

// LIVE-912 (LAUNCH-MARKETING-PLAN §14 Phase 0.3): the summary answer engines quote leads with R1's
// category line, never says you can walk into The Lab today, and no longer carries the dormant
// "Opening Beta rate" branch.
describe('the category line and The Lab tense (LIVE-912)', () => {
  it("opens the summary on R1's category line", async () => {
    const out = await body()
    expect(out).toContain(`> ${CATEGORY_LINE}`)
    expect(out).not.toMatch(/is a Community Collective\./)
  })

  it('puts The Lab in the future and drops the Opening Beta branch', async () => {
    const out = await body()
    expect(out).not.toMatch(/gather at The\s*>?\s*Lab/)
    expect(out).toMatch(/Lab[^.]*planned for 2028/)
    expect(out).not.toContain('Opening Beta')
    expect(out).not.toContain('Frequency Labs')
    expect(out).not.toContain('stays free for everyone')
  })
})
