import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  TRAP_PATH,
  eventSurface,
  guardEventRequest,
  isKnownCrawler,
  rateWindows,
  userAgentVerdict,
} from './event-scrape-guard'

const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
const GPTBOT = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot'
const CLAUDE_USER = 'Mozilla/5.0 (compatible; Claude-User/1.0; +Claude-User@anthropic.com)'
const FACEBOOK_PREVIEW = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'
const GOOGLE_CALENDAR = 'Google-Calendar-Importer'

describe('eventSurface', () => {
  it('names event pages', () => {
    for (const p of ['/events', '/events/', '/events/sunday-sound-bath', '/events/calendar', '/discover/events', '/discover/events/oceanside', '/spaces/fox-point/events', '/spaces/fox-point/calendar']) {
      expect(eventSurface(p), p).toBe('page')
    }
  })
  it('names public feeds', () => {
    for (const p of ['/events/calendar.ics', '/events/sunday-sound-bath/event.ics', '/spaces/fox-point/calendar.ics', '/courses/business-of-community/calendar.ics', '/events/run/abc/calendar.ics']) {
      expect(eventSurface(p), p).toBe('feed')
    }
  })
  it('leaves member, token and create paths alone', () => {
    for (const p of ['/events/new', '/events/mine', '/events/drafts', '/events/claim/tok', '/events/calendar/secret-token', '/spaces/fox-point', '/feed', '/', '/discover/spaces']) {
      expect(eventSurface(p), p).toBeNull()
    }
  })
  it('names the trap', () => {
    expect(eventSurface(TRAP_PATH)).toBe('trap')
  })
})

describe('userAgentVerdict', () => {
  it('never refuses a search engine or an AI answer engine (owner: stay indexable for search, SEO and GEO)', () => {
    for (const ua of [GOOGLEBOT, GPTBOT, CLAUDE_USER, 'Mozilla/5.0 (compatible; bingbot/2.0)', 'PerplexityBot/1.0']) {
      expect(userAgentVerdict('page', ua), ua).toBeNull()
      expect(isKnownCrawler(ua), ua).toBe(true)
    }
  })
  it('refuses self-announced scraping tools on pages', () => {
    expect(userAgentVerdict('page', 'python-requests/2.32.3')).toEqual({ kind: 'refuse', reason: 'scraper-tool' })
    expect(userAgentVerdict('page', 'curl/8.7.1')).toEqual({ kind: 'refuse', reason: 'scraper-tool' })
    expect(userAgentVerdict('page', 'Scrapy/2.11 (+https://scrapy.org)')).toEqual({ kind: 'refuse', reason: 'scraper-tool' })
  })
  it('keeps people and link previews', () => {
    expect(userAgentVerdict('page', CHROME)).toBeNull()
    expect(userAgentVerdict('page', FACEBOOK_PREVIEW)).toBeNull()
    expect(userAgentVerdict('page', null)).toBeNull()
  })
  it('lets calendar apps poll feeds whatever agent they send', () => {
    expect(userAgentVerdict('feed', GOOGLE_CALENDAR)).toBeNull()
    expect(userAgentVerdict('feed', 'curl/8.7.1')).toBeNull()
  })
})

describe('rateWindows', () => {
  it('gives a signed-out reader an hourly and a daily window, never unlimited', () => {
    expect(rateWindows('page', 'anonymous')).toEqual([[150, '1 h'], [500, '1 d']])
    expect(rateWindows('page', 'crawler')[0][0]).toBeGreaterThan(150)
    expect(rateWindows('page', 'member')[0][0]).toBeGreaterThan(150)
    expect(rateWindows('feed', 'anonymous')).toEqual([[40, '1 h']])
  })
})

describe('guardEventRequest', () => {
  const req = (path: string, ua: string | null, extra: Record<string, string> = {}) =>
    new Request(`https://frequencylocal.com${path}`, { headers: { ...(ua ? { 'user-agent': ua } : {}), 'x-forwarded-for': '203.0.113.9', ...extra } })

  it('passes paths that are not event surfaces', async () => {
    expect(await guardEventRequest(req('/pricing', 'curl/8'), '/pricing', false)).toBeNull()
  })
  it('answers 403 to a scraping tool on an event page', async () => {
    const res = await guardEventRequest(req('/events/x', 'python-requests/2.32'), '/events/x', false)
    expect(res?.status).toBe(403)
    expect(res?.headers.get('x-frequency-guard')).toBe('scraper-tool')
  })
  it('lets an AI engine and Googlebot read an event page', async () => {
    expect(await guardEventRequest(req('/events/x', GPTBOT), '/events/x', false)).toBeNull()
    expect(await guardEventRequest(req('/events/x', GOOGLEBOT), '/events/x', false)).toBeNull()
  })
  it('answers 404 on the trap', async () => {
    const res = await guardEventRequest(req(TRAP_PATH, CHROME), TRAP_PATH, false)
    expect(res?.status).toBe(404)
  })
  it('lets a person through (no limiter configured in tests)', async () => {
    expect(await guardEventRequest(req('/events/x', CHROME), '/events/x', false)).toBeNull()
  })
})

describe('robots.txt agrees with the guard', () => {
  const robots = readFileSync('app/robots.ts', 'utf8')
  it('disallows the trap for every robot, so no well-behaved crawler is ever caught', () => {
    expect(robots).toContain(`"${TRAP_PATH}",`)
  })
})
