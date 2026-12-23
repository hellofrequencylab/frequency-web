// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClientBirth } from './client-report'

// WHAT ERROR REPORTING AND TRACING MAY SEE. Birth details, report details and the typed birth city
// must not reach a log, an error report, a trace or analytics on any OneSky path. The other OneSky
// tests cover the console, storage, the address, cookies and the database. This file covers the three
// ways left: the trace of the outside city request, an unexpected failure inside a server action, and
// the two error pages.
//
// MOCKED, in jsdom: the session, the role, the rate limiter, the network and the error reporter
// (@sentry/nextjs is a stand-in that records every call). What the real reporter does with a request
// made while tracing is suppressed was read from the installed SDK (its fetch instrumentation skips
// the breadcrumb and the trace headers, and the span is not recorded). It was not run here.

const world = vi.hoisted(() => ({
  depth: 0, // how many "do not trace" scopes are open right now
  reporter: [] as unknown[][],
  requests: [] as { url: string; untraced: boolean }[],
  calculationFails: null as Error | null,
}))
vi.mock('@sentry/nextjs', () => {
  const record = (name: string) => (...args: unknown[]) => { world.reporter.push([name, ...args]) }
  return {
    suppressTracing: <T,>(run: () => T): T => { world.depth++; try { return run() } finally { world.depth-- } },
    captureException: record('captureException'),
    captureMessage: record('captureMessage'),
    captureEvent: record('captureEvent'),
    addBreadcrumb: record('addBreadcrumb'),
    setContext: record('setContext'),
    setExtra: record('setExtra'),
    setTag: record('setTag'),
    setUser: record('setUser'),
  }
})
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'local-member' }) }))
vi.mock('@/lib/resonance/chart-flag', () => ({ chartResonanceMembersOn: () => true }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))
vi.mock('./report-gate', () => ({ reportGate: async (slug: string) => ({ status: 'open', space: { name: 'Sample Studio', slug } }) }))
vi.mock('./reading', async (original) => {
  const actual = await original<typeof import('./reading')>()
  return {
    ...actual,
    oneskyReading: (...args: Parameters<typeof actual.oneskyReading>) => {
      if (world.calculationFails) throw world.calculationFails
      return actual.oneskyReading(...args)
    },
  }
})
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'sample-studio' }) }))
vi.mock('next/link', () => ({ default: 'a' }))

const { searchBirthCityAction } = await import('@/app/(main)/apps/onesky/actions')
const { prepareReport } = await import('@/app/(main)/spaces/[slug]/onesky/actions')
const { default: MemberError } = await import('@/app/(main)/apps/onesky/error')
const { default: SpaceError } = await import('@/app/(main)/spaces/[slug]/onesky/error')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const TYPED = 'Sampleton'
const SECRETS = ['1972-11-03', '23:10', 'Lisbon', '38.7223', TYPED]
const birth: ClientBirth = { permission: true, date: '1972-11-03', precision: 'exact', time: '23:10', place: { label: 'Lisbon', lat: 38.7223, lng: -9.1393 } }
const logs: string[] = []
const said = () => JSON.stringify(world.reporter) + logs.join('\n')

beforeEach(() => {
  Object.assign(world, { depth: 0, reporter: [], requests: [], calculationFails: null })
  logs.length = 0
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...parts: unknown[]) => { logs.push(parts.map(part => part instanceof Error ? String(part.stack) : String(part)).join(' ')) })
  }
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

function upstream(answer: () => Promise<Response> | Response) {
  vi.stubGlobal('fetch', vi.fn(async (input: unknown) => {
    world.requests.push({ url: String(input), untraced: world.depth > 0 })
    return answer()
  }))
}

describe('the outside request for a birth city', () => {
  it('is made with tracing suppressed, so its address (which holds the typed city) is not recorded as a span, a breadcrumb or a trace header', async () => {
    upstream(() => new Response(JSON.stringify({ features: [] }), { status: 200 }))
    expect(await searchBirthCityAction(TYPED)).toEqual({ status: 'ok', places: [] })
    expect(world.requests).toHaveLength(1)
    expect(world.requests[0].url).toContain('q=' + TYPED) // the address does hold it, which is why it must not be traced
    expect(world.requests[0].untraced).toBe(true)
    expect(world.depth).toBe(0)
  })

  it.each([
    ['the outside service answers with an error', () => new Response('no', { status: 503 })],
    ['the outside service answers with something unreadable', () => new Response('<html>', { status: 200 })],
    ['the connection fails with an error that quotes the request', () => { throw new Error('fetch failed for q=' + TYPED) }],
  ])('stays untraced and reports nothing when %s', async (_label, answer) => {
    upstream(answer as () => Response)
    expect(await searchBirthCityAction(TYPED)).toEqual({ status: 'unavailable' })
    expect(world.requests.every(request => request.untraced)).toBe(true)
    expect(world.reporter).toEqual([])
    expect(said()).not.toContain(TYPED)
  })

  it('tells the error reporter and the log nothing on success either', async () => {
    upstream(() => new Response(JSON.stringify({ features: [] }), { status: 200 }))
    await searchBirthCityAction(TYPED)
    expect(world.reporter).toEqual([])
    expect(logs).toEqual([])
  })
})

describe('an unexpected failure while a client report is calculated', () => {
  it('comes back as one plain message and is not thrown, so the request error recorder never receives it', async () => {
    world.calculationFails = new Error('cannot place 1972-11-03 23:10 Lisbon 38.7223')
    const result = await prepareReport('sample-studio', birth)
    expect(result).toEqual({ error: 'Could not prepare this reading. Check the details and try again.' })
    for (const secret of SECRETS) expect(JSON.stringify(result) + said()).not.toContain(secret)
    expect(world.reporter).toEqual([])
    expect(logs).toEqual([])
  })

  it('still prepares the reading when nothing fails', async () => {
    expect('reading' in await prepareReport('sample-studio', birth)).toBe(true)
    expect(world.reporter).toEqual([])
  })
})

describe('the two OneSky error pages', () => {
  const cases: [string, typeof MemberError][] = [['member', MemberError], ['management', SpaceError]]
  for (const [name, Boundary] of cases) {
    it('the ' + name + ' page sends a fixed message and the reference only, whatever the failure carries', async () => {
      const cause = new Error('cause: Lisbon 38.7223')
      const failure = Object.assign(new Error('could not read 1972-11-03 23:10 ' + TYPED, { cause }), { name: 'Birth 1972-11-03' })
      failure.stack = 'at reading (1972-11-03 23:10 Lisbon)'
      const host = document.createElement('div')
      document.body.append(host)
      const root = createRoot(host)
      await act(async () => { root.render(<Boundary error={failure} reset={() => {}} />) })
      // No reference on this failure: the report says so and carries nothing else.
      expect(world.reporter).toEqual([['captureMessage', 'OneSky page failed', { level: 'error', extra: { digest: null } }]])
      for (const secret of SECRETS) expect(host.innerHTML + said()).not.toContain(secret)
      act(() => root.unmount())
      host.remove()
    })
  }

  it('the shared error face reads only the reference from the failure it is given', () => {
    const code = readFileSync(join(process.cwd(), 'components', 'onesky', 'onesky-status.tsx'), 'utf8')
    expect(code).toContain('error.digest')
    for (const field of ['error.message', 'error.stack', 'error.name', 'error.cause', 'String(error)', 'captureException']) expect(code).not.toContain(field)
  })
})
