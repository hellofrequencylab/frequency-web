// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkReportAccess, prepareReport } from '@/app/(main)/spaces/[slug]/onesky/actions'
import { findA11yViolations, formatViolations } from '@/test/a11y/axe'
import { ClientReports, RECHECK_MS, type CityProps } from './client-reports'
import { OneskyExplorer } from './onesky-explorer'
import { ReportEditor } from './report-editor'

// The real form, the real report builder and the real server action run together in a simulated browser (jsdom).
// MOCKED: the session and the Space role. Every person and detail is invented.
const gate = vi.hoisted(() => ({ admin: true }))
vi.mock('@/lib/resonance/chart-flag', () => ({ chartResonanceMembersOn: () => true }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'local-member' }) }))
vi.mock('@/lib/spaces/team-access', () => ({
  getCurrentTeamAccess: async (id: string) => id === 'studio-id' && gate.admin ? {
    actor: 'local-member',
    canManageMembers: true,
    space: { id, slug: 'sample-studio', name: 'Sample Studio', type: 'space' },
  } : null,
}))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async () => ({ id: 'studio-id', slug: 'sample-studio', name: 'Sample Studio', type: 'space' }) }))
vi.mock('@/lib/spaces/types', () => ({ isConsoleSpaceType: () => true }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const birth = { date: '1972-11-03', time: '23:10', city: 'Lisbon', lat: 38.7223, lng: -9.1393 }
const secrets = [birth.date, birth.time, birth.city, '38.7223', '9.1393']
const City = ({ value, change }: CityProps) => value
  ? <p>City chosen</p>
  : <button type="button" onClick={() => change({ label: birth.city, lat: birth.lat, lng: birth.lng })}>Pick city</button>

let host: HTMLDivElement
let root: Root
const seen: string[] = []
const record = (...parts: unknown[]) => { seen.push(parts.map(part => typeof part === 'string' ? part : JSON.stringify(part)).join(' ')) }
const q = <T extends Element>(selector: string) => host.querySelector<T>(selector)!
const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent === text)!
function fill(element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  const proto = Object.getPrototypeOf(element) as object
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(element, value)
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
}
const settle = async () => { for (let i = 0; i < 20; i++) await act(async () => { await new Promise(done => setTimeout(done, 5)) }) }

async function open(allowed: (() => Promise<boolean>) | undefined = () => checkReportAccess('sample-studio')) {
  await act(async () => {
    root.render(<ClientReports calculate={input => prepareReport('sample-studio', input)} allowed={allowed} City={City} />)
  })
}
async function prepare(precision: 'exact' | 'unknown' = 'exact') {
  await act(async () => { q<HTMLInputElement>('input[type=checkbox]').click() })
  await act(async () => { fill(q('input[type=date]'), birth.date) })
  if (precision === 'unknown') await act(async () => { fill(q('select'), 'unknown') })
  else {
    await act(async () => { fill(q('input[type=time]'), birth.time) })
    await act(async () => { button('Pick city').click() })
  }
  await act(async () => { button('Prepare report').click() })
  await settle()
}

beforeEach(() => {
  gate.admin = true
  seen.length = 0
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, level).mockImplementation(record)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => record('storage', key, value))
  vi.spyOn(history, 'pushState').mockImplementation((_state, _title, url) => record('history', url))
  vi.spyOn(history, 'replaceState').mockImplementation((_state, _title, url) => record('history', url))
  vi.stubGlobal('fetch', vi.fn(async (...request: unknown[]) => { record('fetch', ...request); return new Response('{}') }))
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: vi.fn((...beacon: unknown[]) => { record('beacon', ...beacon); return true }) })
  window.print = vi.fn()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a client session in the browser', () => {
  it('asks for permission before any birth field appears', async () => {
    await open()
    expect(host.querySelector('input[type=date]')).toBeNull()
    expect(host.textContent).toContain('No client record is saved')
    await act(async () => { q<HTMLInputElement>('input[type=checkbox]').click() })
    expect(host.querySelector('input[type=date]')).not.toBeNull()
    // Withdrawing permission removes the fields and whatever was typed.
    await act(async () => { fill(q('input[type=date]'), birth.date) })
    await act(async () => { q<HTMLInputElement>('input[type=checkbox]').click() })
    expect(host.querySelector('input[type=date]')).toBeNull()
    await act(async () => { q<HTMLInputElement>('input[type=checkbox]').click() })
    expect(q<HTMLInputElement>('input[type=date]').value).toBe('')
  })

  it('keeps raw birth details out of the page, the address, storage, the network and the console', async () => {
    const address = location.href
    await open()
    await prepare()
    expect(q('.os-paper h2').textContent).toBe('OneSky · Client reading')
    await act(async () => { fill(q('.os-controls input[type=text]'), 'Client One') })
    await act(async () => { fill(q('textarea'), 'Follow up next month') })
    expect(q('.os-paper h2').textContent).toBe('OneSky · Client One')
    // The typed details were dropped the moment the reading arrived, and the report never shows them.
    for (const secret of secrets) expect(host.innerHTML, secret).not.toContain(secret)
    await act(async () => { button('Print or save PDF').click() })
    expect(window.print).toHaveBeenCalledTimes(1)

    expect(location.href).toBe(address)
    expect(document.cookie).toBe('')
    expect(localStorage.length + sessionStorage.length).toBe(0)
    expect(seen.filter(line => /^(storage|history|fetch|beacon)/.test(line))).toEqual([])
    for (const line of seen) for (const secret of [...secrets, 'Client One', 'Follow up']) expect(line).not.toContain(secret)
  })

  it('Clear session removes the reading, the name, the notes and the form entries', async () => {
    await open()
    await prepare()
    await act(async () => { fill(q('.os-controls input[type=text]'), 'Client One') })
    await act(async () => { fill(q('textarea'), 'Follow up next month') })
    await act(async () => { button('Clear session').click() })
    expect(host.querySelector('.os-paper')).toBeNull()
    expect(host.querySelector('svg')).toBeNull()
    for (const text of ['Client One', 'Follow up', 'Scorpio', 'Life Path']) expect(host.innerHTML).not.toContain(text)
    expect(q<HTMLInputElement>('input[type=checkbox]').checked).toBe(false)
    // The next person starts from an empty report builder.
    await prepare('unknown')
    expect(q<HTMLInputElement>('.os-controls input[type=text]').value).toBe('')
    expect(q<HTMLTextAreaElement>('textarea').value).toBe('')
    expect(host.innerHTML).not.toContain('Client One')
  })

  it('leaving the page clears the session, so Back cannot restore it', async () => {
    await open()
    await prepare()
    expect(host.querySelector('.os-paper')).not.toBeNull()
    await act(async () => { window.dispatchEvent(new Event('pagehide')) })
    expect(host.querySelector('.os-paper')).toBeNull()
    expect(host.innerHTML).not.toContain('Scorpio')
  })

  it('a date-only report says what it leaves out and shows no rising sign, houses or Human Design', async () => {
    await open()
    await act(async () => { q<HTMLInputElement>('input[type=checkbox]').click() })
    await act(async () => { fill(q('select'), 'unknown') })
    expect(host.textContent).toContain('Without a birth time, the report omits rising sign, houses and Human Design.')
    expect(host.querySelector('input[type=time]')).toBeNull()
    await act(async () => { q<HTMLInputElement>('input[type=checkbox]').click() })
    await prepare('unknown')
    // The wheel is a shared Team drawing. Its degree labels are hidden by the date-only rule in report.css,
    // which targets the second label of each planet. This pins that the rule still covers every degree label.
    const degrees = [...host.querySelectorAll('.os-paper svg text')].filter(text => text.textContent!.includes('°'))
    expect(degrees.length).toBeGreaterThan(0)
    expect([...host.querySelectorAll('.os-paper .os-date-only svg g[role="button"] text:nth-of-type(2)')]).toEqual(degrees)
    expect(readFileSync(join(process.cwd(), 'components', 'onesky', 'report.css'), 'utf8'))
      .toContain('.os-date-only svg g[role="button"] text:nth-of-type(2){display:none}')
    expect(host.querySelector('.os-paper svg [aria-label^="Moon"]')).toBeNull()
    const copy = q('.os-paper').cloneNode(true) as HTMLElement
    copy.querySelectorAll('svg, figcaption').forEach(node => node.remove())
    const paper = copy.textContent!
    expect(paper).toContain('Date only')
    expect(paper).not.toMatch(/Rising|House \d|Human Design|\d°|orb/)
    expect(q('.os-paper figcaption').textContent).toContain('No birth time yet, so Rising and the houses are left off.')
    expect([...host.querySelectorAll<HTMLInputElement>('.os-controls input[type=checkbox]')].find(box => box.disabled)).toBeTruthy()
    expect(host.textContent).toContain('Human Design requires a birth time and place.')
  })
})

describe('a role that ends during a session', () => {
  it('refuses the next report', async () => {
    await open()
    gate.admin = false
    await prepare()
    expect(host.querySelector('.os-paper')).toBeNull()
    expect(q('[role=alert]').textContent).toBe('This Space cannot prepare reports.')
  })

  it.each(['focus', 'beforeprint', 'visibilitychange'])('clears a report that is already on screen at the next %s check', async trigger => {
    await open()
    await prepare()
    await act(async () => { fill(q('textarea'), 'Follow up next month') })
    // Still allowed: a check changes nothing.
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await settle()
    expect(host.querySelector('.os-paper')).not.toBeNull()
    gate.admin = false
    await act(async () => { (trigger === 'visibilitychange' ? document : window).dispatchEvent(new Event(trigger)) })
    await settle()
    expect(host.querySelector('.os-paper')).toBeNull()
    expect(host.querySelector('svg')).toBeNull()
    expect(host.innerHTML).not.toContain('Follow up')
    expect(q('[role=alert]').textContent).toBe('Your access to reports for this Space has ended. This session was cleared.')
    // The notice goes away once the session is cleared by hand.
    await act(async () => { button('Clear session').click() })
    expect(host.querySelector('[role=alert]')).toBeNull()
  })

  it('checks again on a timer without any action from the person', async () => {
    const allowed = vi.fn(() => checkReportAccess('sample-studio'))
    await open(allowed)
    await prepare()
    expect(allowed).not.toHaveBeenCalled()
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    // Remount the timer under the controlled clock.
    await act(async () => { button('Clear session').click() })
    await prepare()
    await act(async () => { vi.advanceTimersByTime(RECHECK_MS) })
    vi.useRealTimers()
    await settle()
    expect(allowed).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.os-paper')).not.toBeNull()
    expect(RECHECK_MS).toBeLessThanOrEqual(60_000)
  })

  it('a failed check keeps the session, and no check runs while the form is empty', async () => {
    const allowed = vi.fn(async (): Promise<boolean> => { throw new Error('offline') })
    await open(allowed)
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    expect(allowed).not.toHaveBeenCalled()
    await prepare()
    await act(async () => { window.dispatchEvent(new Event('focus')) })
    await settle()
    expect(allowed).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.os-paper')).not.toBeNull()
  })
})

describe('accessible report and print output', () => {
  async function reading(precision: 'exact' | 'unknown') {
    const result = await prepareReport('sample-studio', precision === 'exact'
      ? { permission: true, date: birth.date, time: birth.time, precision, place: { label: birth.city, lat: birth.lat, lng: birth.lng } }
      : { permission: true, date: birth.date, time: '', precision, place: null })
    if ('error' in result) throw new Error(result.error)
    return result.reading
  }

  it('the form, the report builder and the explorer have no structural accessibility violations', async () => {
    const timed = await reading('exact')
    const dateOnly = await reading('unknown')
    const views = [
      <ClientReports key="form" calculate={async () => ({ error: '' })} City={City} />,
      <ReportEditor key="client" reading={timed} />,
      <ReportEditor key="date" reading={dateOnly} />,
      <ReportEditor key="personal" reading={timed} personal />,
      <OneskyExplorer key="explorer" reading={timed} initialLens="Astrology" />,
      <OneskyExplorer key="explorer-date" reading={dateOnly} initialLens="Chinese zodiac" />,
    ]
    for (const view of views) {
      const violations = await findA11yViolations(view)
      expect(violations, formatViolations(violations)).toEqual([])
    }
  }, 60_000)

  it('the printed report is a labelled article with ordered headings, named charts and every value as text', async () => {
    await open()
    await prepare()
    const paper = q('.os-paper')
    expect(paper.tagName).toBe('ARTICLE')
    expect(paper.getAttribute('aria-label')).toBe('Report preview')
    const levels = [...paper.querySelectorAll('h1,h2,h3,h4')].map(h => Number(h.tagName[1]))
    expect(levels[0]).toBe(2)
    levels.reduce((previous, level) => { expect(level - previous).toBeLessThanOrEqual(1); return level })
    expect([...paper.querySelectorAll('h3')].map(h => h.textContent).filter(title => title !== 'Shared themes')).toEqual(['Astrology', 'Human Design', 'Numerology', 'Chinese zodiac'])
    // A timed chart keeps its degree labels.
    expect(paper.querySelector('.os-date-only')).toBeNull()
    const charts = [...paper.querySelectorAll('svg')]
    expect(charts).toHaveLength(2)
    for (const chart of charts) expect(chart.getAttribute('aria-label')).toMatch(/birth chart wheel|Human Design bodygraph/)
    // A reader who cannot see the drawings still gets every placement, center and number as text.
    for (const text of ['Sun · Scorpio', 'House 1 · ', 'Type · ', 'Centers', 'Life Path · 6', 'Yang · Water · Rat']) expect(paper.textContent).toContain(text)
    // The controls sit outside the article, so they never reach the page.
    expect(paper.querySelector('input,textarea,select')).toBeNull()
    expect(q('.os-controls').contains(button('Print or save PDF'))).toBe(true)
  })

  it('the print stylesheet prints only the report, in dark ink on white, in every theme', () => {
    const css = readFileSync(join(process.cwd(), 'components', 'onesky', 'report.css'), 'utf8')
    const print = css.slice(css.indexOf('@media print'))
    expect(print).toContain('body:has(.os-paper) :not(:has(.os-paper),.os-paper,.os-paper *){display:none!important}')
    expect(print).toMatch(/\.os-paper\{[^}]*background:white!important;color:black!important/)
    expect(print).toContain('.os-paper figure button{display:none}')
    expect(print).toMatch(/break-inside:avoid/)
    // The charts and their captions take theme colors. A dark theme must not print pale ink or dark panels.
    const tokens = /\.os-paper\{(--[^}]+)\}/.exec(print)?.[1] ?? ''
    for (const token of ['--color-text:#000', '--color-text-muted:#333', '--color-surface:#fff', '--color-canvas:#fff', '--color-border:', '--color-border-strong:', '--color-primary-strong:', '--color-primary-bg:#fff']) {
      expect(tokens, token).toContain(token)
    }
  })
})
