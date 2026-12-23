// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findA11yViolations, formatViolations } from '@/test/a11y/axe'
import type { BirthCityResult } from '@/lib/onesky/birth-city-search'
import { BirthCitySearch, SEARCH_DELAY_MS } from './birth-city-search'

// The city field in a simulated browser (jsdom). MOCKED: the server action is a stand-in passed as `search`,
// and `fetch` is a tripwire: the field must never make a request of its own. Every place is invented.
vi.mock('@/app/(main)/apps/onesky/actions', () => ({ searchBirthCityAction: async () => ({ status: 'unavailable' }) }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const TYPED = 'Sampleton'
const place = { label: 'Sampleton, Sample Region, Sampleland', lat: 38.7223, lng: -9.1393 }

let host: HTMLDivElement
let root: Root
const seen: string[] = []
const record = (...parts: unknown[]) => { seen.push(parts.map(part => typeof part === 'string' ? part : JSON.stringify(part)).join(' ')) }
const input = () => host.querySelector<HTMLInputElement>('input')!
const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === text)
function type(value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value)
  input().dispatchEvent(new Event('input', { bubbles: true }))
}
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
async function show(search: (query: string) => Promise<BirthCityResult>, onPick = vi.fn()) {
  await act(async () => { root.render(<BirthCitySearch search={search} onPick={onPick} />) })
  return onPick
}
async function typeAndWait(value: string) {
  await act(async () => { type(value) })
  await wait(SEARCH_DELAY_MS + 1)
}

beforeEach(() => {
  vi.useFakeTimers()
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
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the birth city field', () => {
  it('asks the server once typing pauses, shows that it is searching, then lists places to pick', async () => {
    let answer!: (result: BirthCityResult) => void
    const search = vi.fn(() => new Promise<BirthCityResult>(resolve => { answer = resolve }))
    const onPick = await show(search)
    await act(async () => { type('Sa') })
    await act(async () => { type(TYPED) })
    expect(search).not.toHaveBeenCalled()
    await wait(SEARCH_DELAY_MS + 1)
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith(TYPED)
    expect(host.querySelector('[role=status]')!.textContent).toBe('Searching…')
    await act(async () => { answer({ status: 'ok', places: [place] }) })
    expect(host.querySelector('[role=status]')!.textContent).toBe('')
    await act(async () => { button(place.label)!.click() })
    expect(onPick).toHaveBeenCalledWith(place)
  })

  it('does not search a single letter, and says so when nothing matched', async () => {
    const search = vi.fn(async (): Promise<BirthCityResult> => ({ status: 'ok', places: [] }))
    await show(search)
    await typeAndWait('S')
    expect(search).not.toHaveBeenCalled()
    await typeAndWait(TYPED)
    expect(host.querySelector('[role=status]')!.textContent).toBe('No city or town matched. Check the spelling, or try a larger town nearby.')
  })

  const refusals: [BirthCityResult['status'], string][] = [
    ['invalid', 'Use the name of a city or town, up to 80 letters.'],
    ['limited', 'Too many searches. Wait a minute, then try again.'],
    ['denied', 'Sign in again to search for a city.'],
    ['unavailable', 'City search is not available right now.'],
  ]
  for (const [status, message] of refusals) {
    it('explains "' + status + '" in an alert and offers no stale list', async () => {
      const search = vi.fn(async (): Promise<BirthCityResult> => ({ status } as BirthCityResult))
      await show(search)
      await typeAndWait(TYPED)
      expect(host.querySelector('[role=alert]')!.textContent).toContain(message)
      expect(host.querySelector('ul')).toBeNull()
    })
  }

  it('recovers from an outage: Try again repeats the same search and shows the places', async () => {
    const answers: BirthCityResult[] = [{ status: 'unavailable' }, { status: 'ok', places: [place] }]
    const search = vi.fn(async () => answers.shift()!)
    const onPick = await show(search)
    await typeAndWait(TYPED)
    expect(host.querySelector('[role=alert]')!.textContent).toContain('City search is not available right now.')
    await act(async () => { button('Try again')!.click() })
    await wait(1)
    expect(search).toHaveBeenCalledTimes(2)
    expect(search).toHaveBeenLastCalledWith(TYPED)
    expect(host.querySelector('[role=alert]')).toBeNull()
    await act(async () => { button(place.label)!.click() })
    expect(onPick).toHaveBeenCalledWith(place)
  })

  it('treats a dropped connection to our own server as an outage, not a crash', async () => {
    const search = vi.fn(async (): Promise<BirthCityResult> => { throw new Error('network down while sending ' + TYPED) })
    await show(search)
    await typeAndWait(TYPED)
    expect(host.querySelector('[role=alert]')!.textContent).toContain('City search is not available right now.')
    expect(button('Try again')).toBeDefined()
    expect(seen).toEqual([])
  })

  it('ignores a slow answer to text the person has since changed', async () => {
    const waiting: ((result: BirthCityResult) => void)[] = []
    const search = vi.fn(() => new Promise<BirthCityResult>(resolve => { waiting.push(resolve) }))
    await show(search)
    await typeAndWait('Old')
    await typeAndWait('Newfield')
    await act(async () => { waiting[1]({ status: 'ok', places: [{ ...place, label: 'Newfield, Sampleland' }] }) })
    await act(async () => { waiting[0]({ status: 'ok', places: [place] }) })
    expect(button('Newfield, Sampleland')).toBeDefined()
    expect(button(place.label)).toBeUndefined()
  })

  it('keeps the typed city out of the address, storage, the console and the browser’s own form memory', async () => {
    const address = location.href
    const search = vi.fn(async (): Promise<BirthCityResult> => ({ status: 'ok', places: [place] }))
    await show(search)
    await typeAndWait(TYPED)
    expect(input().getAttribute('autocomplete')).toBe('off')
    expect(input().getAttribute('name')).toBeNull()
    expect(input().maxLength).toBe(80)
    expect(location.href).toBe(address)
    expect(document.cookie).toBe('')
    expect(localStorage.length + sessionStorage.length).toBe(0)
    // The field itself makes no request: the only way out is the server action it was given.
    expect(seen).toEqual([])
  })

  it('names its input, announces results, and passes the structural accessibility rules', async () => {
    const search = vi.fn(async (): Promise<BirthCityResult> => ({ status: 'ok', places: [place] }))
    await show(search)
    await typeAndWait(TYPED)
    expect(input().getAttribute('aria-label')).toBe('Search the city or town')
    expect(host.querySelector('ul button')!.textContent).toBe(place.label)
    vi.useRealTimers() // the checker waits on real time
    const violations = await findA11yViolations(<BirthCitySearch search={search} onPick={() => {}} />)
    expect(violations, formatViolations(violations)).toEqual([])
  })
})
