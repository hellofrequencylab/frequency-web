import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// SCAN-1461: the guard must never trap or squeeze a search or AI crawler, and calendar apps polling a
// subscribed feed from a shared address get the roomy feed window.
const calls = vi.hoisted(() => ({ marked: [] as string[], windows: [] as string[], trapped: false }))
vi.mock('@/lib/rate-limit', () => ({
  clientIp: () => '203.0.113.9',
  markFor: async (key: string) => {
    calls.marked.push(key)
  },
  isMarked: async () => calls.trapped,
  rateLimitOk: async (key: string) => {
    calls.windows.push(key)
    return true
  },
}))

import { TRAP_PATH, guardEventRequest, isKnownCrawler } from './event-scrape-guard'

const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
const CHROME = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
const req = (path: string, ua: string) => new Request(`https://frequencylocal.com${path}`, { headers: { 'user-agent': ua } })

beforeEach(() => {
  calls.marked = []
  calls.windows = []
  calls.trapped = false
})

describe('crawlers and the trap', () => {
  it('never marks a search crawler that fetches the trap', async () => {
    await guardEventRequest(req(TRAP_PATH, GOOGLEBOT), TRAP_PATH, false)
    expect(calls.marked).toEqual([])
  })
  it('still marks a signed-out browser-looking copier', async () => {
    await guardEventRequest(req(TRAP_PATH, CHROME), TRAP_PATH, false)
    expect(calls.marked).toEqual(['event-trap:203.0.113.9'])
  })
  it('lets a crawler read event pages from a marked address', async () => {
    calls.trapped = true
    expect(await guardEventRequest(req('/events/x', GOOGLEBOT), '/events/x', false)).toBeNull()
    expect((await guardEventRequest(req('/events/x', CHROME), '/events/x', false))?.status).toBe(403)
  })
})

describe('windows', () => {
  it('gives Google Calendar polling a feed the roomy window', async () => {
    await guardEventRequest(req('/events/calendar.ics', 'Google-Calendar-Importer'), '/events/calendar.ics', false)
    expect(calls.windows).toEqual(['events:feed:crawler:1 h'])
  })
  it('a calendar agent on an event page is just a signed-out reader', async () => {
    await guardEventRequest(req('/events/x', 'Google-Calendar-Importer'), '/events/x', false)
    expect(calls.windows[0]).toBe('events:page:anonymous:1 h')
  })
})

describe('robots.txt and the guard name the same AI crawlers', () => {
  it('every AI bot robots.txt welcomes is a known crawler', () => {
    const src = readFileSync('app/robots.ts', 'utf8')
    const block = src.slice(src.indexOf('const AI_BOTS = ['), src.indexOf('];', src.indexOf('const AI_BOTS = [')))
    const names = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((n) => n !== 'Google-Extended')
    expect(names.length).toBeGreaterThan(10)
    expect(names.filter((n) => !isKnownCrawler(n))).toEqual([])
  })
})
