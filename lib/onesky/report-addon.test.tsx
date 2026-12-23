// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CityProps } from '@/components/onesky/client-reports'
import type { ClientBirth } from './client-report'

// THE CLIENT REPORTS ADD-ON (Path A's allowance answer 5: `onesky_client_reports` is reserved for
// authorized report operators). Two questions decide a client report, in this order:
//   1. May this person prepare reports for this Space? lib/onesky/report-access.ts (the Team seat).
//   2. Does this Space hold the add-on right now? lib/onesky/report-addon.ts.
// Both are asked again on every request by lib/onesky/report-gate.ts.
//
// MOCKED, in jsdom: question 1 is faked as "yes, an owner or admin" (its own rules are proven in
// report-access.test.ts), and question 2 is a FAKED DECISION switched by hand, because the purchase
// and its ledger are Path A's and do not exist yet. Nothing here proves a real purchase, refund or
// plan. No browser was used.

const world = vi.hoisted(() => ({
  operator: true,
  addOn: false as unknown,
  asked: [] as unknown[],
  database: 0,
}))
const real = vi.hoisted(() => ({ decision: null as null | ((request: { spaceSlug: string }) => Promise<{ allowed: boolean }>) }))
const SPACES: Record<string, string> = { 'sample-studio': 'Sample Studio', 'second-studio': 'Second Studio' }
vi.mock('./report-access', () => ({
  reportSpace: async (slug: string) => (world.operator && SPACES[slug] ? { name: SPACES[slug], slug } : null),
}))
vi.mock('./report-denied', () => ({ reportDeniedSpace: async (slug: string) => (SPACES[slug] ? { name: SPACES[slug] } : null) }))
vi.mock('./report-addon', async (original) => {
  const actual = await original<typeof import('./report-addon')>()
  real.decision = actual.clientReportsAddOnDecision
  return {
    ...actual,
    clientReportsAddOnDecision: async (request: { spaceSlug: string }) => {
      world.asked.push(request)
      if (world.addOn instanceof Error) throw world.addOn
      if (world.addOn && typeof world.addOn === 'object') return world.addOn
      return { allowed: world.addOn }
    },
  }
})
vi.mock('@/lib/supabase/server', () => ({ createClient: () => { world.database++; throw new Error('no database here') } }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { world.database++; throw new Error('no database here') } }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))
vi.mock('next/link', () => ({ default: 'a' }))
vi.mock('@/components/templates', () => ({
  FocusTemplate: ({ back, title, children }: { back?: { href: string; label: string }; title?: string; children: React.ReactNode }) =>
    <main><a data-back href={back?.href}>{back?.label}</a><h1>{title}</h1>{children}</main>,
}))
vi.mock('@/app/(main)/spaces/[slug]/onesky/birth-city', () => ({ BirthCity: () => null }))

const { prepareReport, checkReportAccess } = await import('@/app/(main)/spaces/[slug]/onesky/actions')
const { default: SpacePage } = await import('@/app/(main)/spaces/[slug]/onesky/page')
const { reportGate } = await import('./report-gate')
const { ClientReports } = await import('@/components/onesky/client-reports')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const birth: ClientBirth = {
  permission: true, date: '1972-11-03', precision: 'exact', time: '23:10', place: { label: 'Lisbon', lat: 38.7223, lng: -9.1393 },
}
const REFUSED = { error: 'This Space cannot prepare reports.' }
const page = async (slug = 'sample-studio') => renderToStaticMarkup(await SpacePage({ params: Promise.resolve({ slug }) }))

beforeEach(() => { Object.assign(world, { operator: true, addOn: false, asked: [], database: 0 }) })

describe('an owner or admin of a free Space', () => {
  it('without the add-on is refused a client reading, by the action and by the page', async () => {
    const result = await prepareReport('sample-studio', birth)
    expect(result).toEqual(REFUSED)
    expect(await checkReportAccess('sample-studio')).toBe(false)
    expect(await reportGate('sample-studio')).toEqual({ status: 'addon', space: { name: 'Sample Studio', slug: 'sample-studio' } })

    const markup = await page()
    expect(markup).toContain('Client reports are not on for Sample Studio')
    expect(markup).toContain('href="/apps?space=sample-studio"')
    expect(markup).toContain('href="/apps/onesky"')
    expect(markup).not.toContain('<form')
    expect(markup).not.toContain('Prepare report')
  })

  it('with the add-on is given the reading and the form', async () => {
    world.addOn = true
    const result = await prepareReport('sample-studio', birth)
    expect('reading' in result).toBe(true)
    expect(await checkReportAccess('sample-studio')).toBe(true)
    const markup = await page()
    expect(markup).toContain('<form')
    expect(markup).not.toContain('Client reports are not on')
  })

  it('is asked again on every request, so adding or removing the add-on takes effect on the next one', async () => {
    world.addOn = true
    expect('reading' in await prepareReport('sample-studio', birth)).toBe(true)
    world.addOn = false
    expect(await prepareReport('sample-studio', birth)).toEqual(REFUSED)
    world.addOn = true
    expect('reading' in await prepareReport('sample-studio', birth)).toBe(true)
    expect(world.asked).toEqual([{ spaceSlug: 'sample-studio' }, { spaceSlug: 'sample-studio' }, { spaceSlug: 'sample-studio' }])
  })

  it.each([
    ['the decision cannot be read', new Error('ledger unavailable')],
    ['the answer is truthy but not exactly yes', { allowed: 'yes' }],
    ['the answer is empty', {}],
  ])('is refused when %s', async (_label, answer) => {
    world.addOn = answer
    expect(await prepareReport('sample-studio', birth)).toEqual(REFUSED)
    expect(await checkReportAccess('sample-studio')).toBe(false)
  })

  it('never sends the client to the decision: only the Space is named', async () => {
    world.addOn = true
    await prepareReport('sample-studio', birth)
    const sent = JSON.stringify(world.asked)
    for (const raw of ['1972-11-03', '23:10', 'Lisbon', '38.7223']) expect(sent).not.toContain(raw)
  })
})

describe('the add-on belongs to one Space and to its report operators', () => {
  it("is not asked for a person who may not prepare this Space's reports, with or without the add-on", async () => {
    world.operator = false
    world.addOn = true
    expect(await prepareReport('sample-studio', birth)).toEqual(REFUSED)
    expect(await checkReportAccess('sample-studio')).toBe(false)
    expect(await reportGate('sample-studio')).toEqual({ status: 'closed' })
    expect(world.asked).toEqual([])
    // The page keeps the role message. It says nothing about the add-on to someone who is not an operator.
    const markup = await page()
    expect(markup).toContain('Client reports are for owners and admins')
    expect(markup).not.toContain('not on for')
  })

  it('is asked about the Space in the address, never another one', async () => {
    world.addOn = true
    await prepareReport('second-studio', birth)
    expect(world.asked).toEqual([{ spaceSlug: 'second-studio' }])
  })
})

describe('an add-on that ends while a report is open', () => {
  let host: HTMLDivElement
  let root: Root
  const City = ({ value, change }: CityProps) => value
    ? <p>City chosen</p>
    : <button type="button" onClick={() => change({ label: 'Lisbon', lat: 38.7223, lng: -9.1393 })}>Pick city</button>
  const q = <T extends Element>(selector: string) => host.querySelector<T>(selector)!
  const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent === text)!
  function fill(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element) as object, 'value')!.set!.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const settle = async () => { for (let i = 0; i < 20; i++) await act(async () => { await new Promise(done => setTimeout(done, 5)) }) }
  async function prepare() {
    await act(async () => { q<HTMLInputElement>('input[type=checkbox]').click() })
    await act(async () => { fill(q('input[type=date]'), birth.date) })
    await act(async () => { fill(q('input[type=time]'), birth.time) })
    await act(async () => { button('Pick city').click() })
    await act(async () => { button('Prepare report').click() })
    await settle()
  }
  beforeEach(async () => {
    world.addOn = true
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    window.print = vi.fn()
    await act(async () => {
      root.render(<ClientReports calculate={prepareReport.bind(null, 'sample-studio')} allowed={checkReportAccess.bind(null, 'sample-studio')} City={City} />)
    })
  })
  afterEach(() => { act(() => root.unmount()); host.remove() })

  it('closes the report at the next check, clears what was typed, and refuses the next one', async () => {
    await prepare()
    expect(host.querySelector('.os-paper')).not.toBeNull()
    await act(async () => { fill(q('textarea'), 'Follow up next month') })
    // Still held: a check changes nothing.
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await settle()
    expect(host.querySelector('.os-paper')).not.toBeNull()

    world.addOn = false // the add-on is removed; the role is unchanged
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await settle()
    expect(host.querySelector('.os-paper')).toBeNull()
    expect(host.querySelector('svg')).toBeNull()
    expect(host.innerHTML).not.toContain('Follow up')
    expect(q('[role=alert]').textContent).toBe('Your access to reports for this Space has ended. This session was cleared.')

    await prepare()
    expect(host.querySelector('.os-paper')).toBeNull()
    expect(q('[role=alert]').textContent).toBe('This Space cannot prepare reports.')
  })

  it('closes it before printing too', async () => {
    await prepare()
    world.addOn = false
    await act(async () => { window.dispatchEvent(new Event('beforeprint')) })
    await settle()
    expect(host.querySelector('.os-paper')).toBeNull()
  })
})

describe('the boundary as it stands today', () => {
  it('cannot be bought yet, so it says yes for every Space: nothing is taken away (rule: report-addon-decision.test.ts)', async () => {
    expect(await real.decision!({ spaceSlug: 'sample-studio' })).toEqual({ allowed: true })
  })

  it('keeps the new files free of storage, logging, tracking and navigation, like the rest of the report path', () => {
    const banned = [
      /supabase/i, /createAdminClient|createClient/, /\.insert\(|\.upsert\(|\.update\(|\.rpc\(/,
      /localStorage|sessionStorage|indexedDB|document\.cookie|next\/headers|cookies\(/,
      /console\./, /sentry|posthog|analytics|track\(|capture\(/i, /sendBeacon|fetch\(/,
      /useRouter|useSearchParams|searchParams|pushState|replaceState|redirect\(|location\.(href|search|hash)/,
      /revalidatePath|revalidateTag|unstable_cache|['"]use cache['"]/,
    ]
    for (const file of ['report-addon.ts', 'report-gate.ts']) {
      const code = readFileSync(join(process.cwd(), 'lib', 'onesky', file), 'utf8')
      for (const rule of banned) expect(rule.test(code), file + ' ' + rule).toBe(false)
    }
  })
})
