import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { searchBirthCityAction } from '@/app/(main)/apps/onesky/actions'
import { BIRTH_CITY_LIMIT, BIRTH_CITY_TIMEOUT_MS, birthCityQuery } from './birth-city-search'

// MOCKED: the session, the rate limiter and the network. No request leaves this machine: `fetch` is a
// stand-in that records what it was asked and answers from a fixture. Every place and person is invented.
const world = vi.hoisted(() => ({
  caller: 'local-member' as string | null,
  open: true,
  limited: false,
  limits: [] as unknown[][],
  database: 0,
}))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => (world.caller ? { id: world.caller } : null) }))
vi.mock('@/lib/resonance/chart-flag', () => ({ chartResonanceMembersOn: () => world.open }))
vi.mock('@/lib/rate-limit', () => ({
  rateLimitOk: async (...args: unknown[]) => { world.limits.push(args); return !world.limited },
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => { world.database++; throw new Error('city search must not touch the database') } }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { world.database++; throw new Error('city search must not touch the database') } }))
// A request made from a real page carries these. None of them may reach the outside service.
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ cookie: 'sb-session=secret-cookie', 'x-forwarded-for': '203.0.113.7', referer: 'https://app.example.test/apps/onesky' }),
  cookies: async () => ({ getAll: () => [{ name: 'sb-session', value: 'secret-cookie' }], get: () => ({ value: 'secret-cookie' }) }),
}))

const TYPED = 'Sampleton'
const feature = (name: string, extra: Record<string, unknown> = {}, at: [number, number] = [-9.1393, 38.7223]) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: at },
  properties: { name, state: 'Sample Region', country: 'Sampleland', osm_id: 4242, osm_type: 'R', extent: [1, 2, 3, 4], postcode: '0000', ...extra },
})
const calls: { url: string; init: RequestInit | undefined }[] = []
const seen: string[] = []
const record = (...parts: unknown[]) => { seen.push(parts.map(part => part instanceof Error ? String(part.stack) : typeof part === 'string' ? part : JSON.stringify(part)).join(' ')) }
function upstream(answer: (url: string, init?: RequestInit) => Promise<Response> | Response) {
  vi.stubGlobal('fetch', vi.fn(async (input: unknown, init?: RequestInit) => {
    calls.push({ url: String(input), init })
    return answer(String(input), init)
  }))
}
const ok = (features: unknown[]) => new Response(JSON.stringify({ type: 'FeatureCollection', features }), { status: 200 })

beforeEach(() => {
  Object.assign(world, { caller: 'local-member', open: true, limited: false, limits: [], database: 0 })
  calls.length = 0
  seen.length = 0
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, level).mockImplementation(record)
  upstream(() => ok([feature('Sampleton')]))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('who may search for a birth city', () => {
  it('answers a signed-in member and refuses a signed-out visitor before any outside request', async () => {
    expect(await searchBirthCityAction(TYPED)).toEqual({ status: 'ok', places: [{ label: 'Sampleton, Sample Region, Sampleland', lat: 38.7223, lng: -9.1393 }] })
    expect(calls).toHaveLength(1)
    world.caller = null
    expect(await searchBirthCityAction(TYPED)).toEqual({ status: 'denied' })
    expect(calls).toHaveLength(1)
  })

  it('refuses everyone while the chart feature is switched off', async () => {
    world.open = false
    expect(await searchBirthCityAction(TYPED)).toEqual({ status: 'denied' })
    expect(calls).toHaveLength(0)
  })

  it('counts each search against the member, not the address, and stops at the limit', async () => {
    await searchBirthCityAction(TYPED)
    expect(world.limits).toHaveLength(1)
    const [bucket, id, limit, window] = world.limits[0]
    expect(bucket).toBe('onesky-birth-city')
    expect(id).toBe('local-member')
    expect(limit).toBe(BIRTH_CITY_LIMIT)
    expect(window).toBe('60 s')
    // The counter's key must hold the member only: never the text that was typed.
    expect(JSON.stringify(world.limits)).not.toContain(TYPED)
    world.limited = true
    expect(await searchBirthCityAction(TYPED)).toEqual({ status: 'limited' })
    expect(calls).toHaveLength(1)
  })

  it('never opens a database client', async () => {
    await searchBirthCityAction(TYPED)
    expect(world.database).toBe(0)
  })
})

describe('what may be typed', () => {
  it('accepts real place names and normalises spacing', () => {
    for (const name of ['Lisbon', "L'Aquila", 'Saint-Étienne', 'Washington, D.C.', '100 Mile House', 'São Paulo', '京都', 'Ağrı', 'Sampleton (Old Town)']) {
      expect(birthCityQuery(name), name).toBe(name.normalize('NFC'))
    }
    expect(birthCityQuery('  New    Sampleton  ')).toBe('New Sampleton')
  })

  it('rejects text that is too short, too long, or not a place name, without an outside request', async () => {
    const bad: unknown[] = ['', ' ', 'a', 'x'.repeat(81), 'https://example.test/a?b=c', 'Sample<script>', 'a@example.test', 'Sample\nton', 'Sample\u0000ton', 'a&layer=house', 'city;drop', '1972-11-03 23:10', null, undefined, 42, { q: 'Sampleton' }, ['Sampleton']]
    for (const text of bad) {
      expect(birthCityQuery(text), JSON.stringify(text)).toBeNull()
      expect(await searchBirthCityAction(text as string), JSON.stringify(text)).toEqual({ status: 'invalid' })
    }
    expect(calls).toHaveLength(0)
    // Refused text is not counted against the member either: nothing was looked up.
    expect(world.limits).toHaveLength(0)
  })
})

describe('what the outside service receives', () => {
  it('gets the query text and fixed settings only', async () => {
    await searchBirthCityAction('  ' + TYPED + ' ')
    const { url, init } = calls[0]
    const target = new URL(url)
    expect(target.origin + target.pathname).toBe('https://photon.komoot.io/api/')
    expect(target.searchParams.get('q')).toBe(TYPED)
    expect([...new Set(target.searchParams.keys())].sort()).toEqual(['lang', 'layer', 'limit', 'q'])
    expect(target.searchParams.getAll('layer')).toEqual(['city', 'locality', 'district'])
    expect(target.username + target.password + target.hash).toBe('')
    // No cookie, member id, forwarded address or referrer travels with it.
    expect(init?.credentials).toBe('omit')
    expect(init?.referrer).toBe('')
    expect(init?.referrerPolicy).toBe('no-referrer')
    expect(init?.redirect).toBe('error')
    expect(init?.cache).toBe('no-store')
    expect((init?.method ?? 'GET').toUpperCase()).toBe('GET')
    expect(init?.body).toBeUndefined()
    const sent = [...new Headers(init?.headers).keys()]
    expect(sent.filter(name => name !== 'accept')).toEqual([])
    const whole = url + JSON.stringify(init, (_key, value) => value instanceof AbortSignal ? undefined : value) + JSON.stringify([...new Headers(init?.headers)])
    for (const secret of ['local-member', 'secret-cookie', '203.0.113.7', 'example.test', 'sb-session']) expect(whole).not.toContain(secret)
  })

  it('is asked fresh every time: two members typing the same city share no stored answer', async () => {
    await searchBirthCityAction(TYPED)
    world.caller = 'second-member'
    await searchBirthCityAction(TYPED)
    await searchBirthCityAction(TYPED)
    expect(calls).toHaveLength(3)
  })
})

describe('what comes back to the form', () => {
  it('keeps the label and the point, drops everything else, removes repeats and caps the list', async () => {
    upstream(() => ok([
      feature('Sampleton'), feature('Sampleton'),
      feature('Northfield', { state: undefined }), feature('', { state: undefined, country: undefined }),
      feature('Farpoint', {}, [999, 0]), feature('Nullpoint', {}, ['a', 'b'] as never), { properties: { name: 'No geometry' } }, null, 'text',
      feature('x'.repeat(300)),
      ...Array.from({ length: 12 }, (_, n) => feature('Town ' + n)),
    ]))
    const result = await searchBirthCityAction(TYPED)
    if (result.status !== 'ok') throw new Error('expected places')
    expect(result.places.slice(0, 2)).toEqual([
      { label: 'Sampleton, Sample Region, Sampleland', lat: 38.7223, lng: -9.1393 },
      { label: 'Northfield, Sampleland', lat: 38.7223, lng: -9.1393 },
    ])
    expect(result.places).toHaveLength(6)
    for (const place of result.places) {
      expect(Object.keys(place).sort()).toEqual(['label', 'lat', 'lng'])
      expect(place.label.length).toBeLessThanOrEqual(120)
    }
    expect(JSON.stringify(result)).not.toMatch(/osm_|extent|postcode|Farpoint|Nullpoint|No geometry/)
  })

  it('answers an empty list when nothing matches', async () => {
    upstream(() => ok([]))
    expect(await searchBirthCityAction(TYPED)).toEqual({ status: 'ok', places: [] })
  })
})

describe('when the outside service fails', () => {
  const failures: [string, () => Promise<Response> | Response][] = [
    ['a refused connection', () => { throw new TypeError('fetch failed: https://photon.komoot.io/api/?q=' + TYPED) }],
    ['a server error', () => new Response('upstream broke for ' + TYPED, { status: 503 })],
    ['a rate limit', () => new Response('', { status: 429 })],
    ['a reply that is not JSON', () => new Response('<html>' + TYPED + '</html>', { status: 200 })],
    ['a reply of the wrong shape', () => new Response(JSON.stringify({ features: 'none' }), { status: 200 })],
  ]
  for (const [name, answer] of failures) {
    it('reports "unavailable" for ' + name + ', with no detail and nothing logged', async () => {
      upstream(answer)
      const result = await searchBirthCityAction(TYPED)
      expect(result).toEqual({ status: 'unavailable' })
      expect(seen).toEqual([])
    })
  }

  it('gives up after the timeout and cancels the outside request', async () => {
    vi.useFakeTimers()
    let cancelled = false
    upstream((_url, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => { cancelled = true; reject(new DOMException('aborted', 'AbortError')) })
    }))
    const pending = searchBirthCityAction(TYPED)
    await vi.advanceTimersByTimeAsync(BIRTH_CITY_TIMEOUT_MS - 1)
    expect(cancelled).toBe(false)
    await vi.advanceTimersByTimeAsync(2)
    expect(await pending).toEqual({ status: 'unavailable' })
    expect(cancelled).toBe(true)
    expect(BIRTH_CITY_TIMEOUT_MS).toBeLessThanOrEqual(5000)
  })

  it('writes the typed city to no log, on success or failure', async () => {
    await searchBirthCityAction(TYPED)
    world.limited = true
    await searchBirthCityAction(TYPED)
    world.limited = false
    world.caller = null
    await searchBirthCityAction(TYPED)
    expect(seen).toEqual([])
  })
})

// What the browser downloads for the two OneSky screens. A file marked 'use server' is the edge: the
// browser gets a reference to its actions, never its code, so the walk stops there.
describe('the browser side of OneSky', () => {
  const root = resolve(__dirname, '../..')
  const OUTSIDE = /komoot|photon|nominatim/i
  function resolveImport(from: string, spec: string): string | null {
    const base = spec.startsWith('@/') ? join(root, spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null
    if (!base) return null
    for (const candidate of [base, base + '.ts', base + '.tsx', join(base, 'index.ts'), join(base, 'index.tsx')]) {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
    }
    return null
  }
  function browserFiles(entries: string[]) {
    const files = new Map<string, string>()
    const queue = entries.map(entry => join(root, entry))
    while (queue.length) {
      const file = queue.pop()!
      if (files.has(file) || !/\.tsx?$/.test(file)) continue
      const source = readFileSync(file, 'utf8')
      if (/^\s*['"]use server['"]/.test(source)) continue
      files.set(file, source)
      for (const match of source.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)) {
        const line = source.slice(source.lastIndexOf('\n', match.index) + 1, match.index)
        if (/^\s*import\s+type\b/.test(line + 'import')) continue
        const next = resolveImport(file, match[1])
        if (next) queue.push(next)
      }
    }
    return files
  }
  const entries = [
    'app/(main)/spaces/[slug]/onesky/birth-city.tsx',
    'components/onesky/client-reports.tsx',
    'components/onesky/birth-city-search.tsx',
    'components/profile/member-chart-editor.tsx',
    'components/onesky/onesky-explorer.tsx',
    'components/onesky/report-editor.tsx',
  ]

  it('is a walk that does catch the shared browser search, which still calls the outside host', () => {
    // The control: this is the path both forms used before. If the walk could not see it, the test below would prove nothing.
    const files = browserFiles(['components/admin/location-autocomplete.tsx'])
    const naming = [...files].filter(([, source]) => /photon\.komoot\.io/.test(source)).map(([file]) => file.slice(root.length + 1))
    expect(naming).toContain('lib/geocode.ts')
  })

  it('reaches no file that names the outside geocoding host or the shared browser search', () => {
    const files = browserFiles(entries)
    expect(files.size).toBeGreaterThan(entries.length)
    const naming = [...files].filter(([, source]) => OUTSIDE.test(source)).map(([file]) => file.slice(root.length + 1))
    expect(naming).toEqual([])
    const names = [...files.keys()].map(file => file.slice(root.length + 1))
    expect(names).not.toContain('lib/geocode.ts')
    expect(names).not.toContain('components/admin/location-autocomplete.tsx')
    expect(names).not.toContain('lib/onesky/birth-city-search.ts')
  })

  it('calls the server action, which is marked for the server and keeps the host out of the browser', () => {
    const action = readFileSync(join(root, 'app/(main)/apps/onesky/actions.ts'), 'utf8')
    expect(action).toMatch(/^'use server'/)
    const core = readFileSync(join(root, 'lib/onesky/birth-city-search.ts'), 'utf8')
    expect(core).toMatch(/^import 'server-only'/)
    const field = readFileSync(join(root, 'components/onesky/birth-city-search.tsx'), 'utf8')
    expect(field).toContain("from '@/app/(main)/apps/onesky/actions'")
    expect(field).not.toMatch(/\bfetch\s*\(/)
  })
})
