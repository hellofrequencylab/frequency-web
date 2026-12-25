// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { REDACTED_PAGE_TITLE } from '@/lib/analytics/sanitize'
import {
  CONSENT_COOKIE,
  CONSENT_REGION_COOKIE,
  PRIOR_CONSENT_COUNTRIES,
  analyticsAllowed,
  cookiesToClearOnWithdrawal,
  gaBootstrapScript,
  parseConsentChoice,
  requiresPriorConsent,
  shouldAskForConsent,
  type ConsentChoice,
} from './cookie-consent'

// ── 🔴 THE ORDERING ARM (OWN-061). A SOURCE-SHAPE GUARD CANNOT CATCH THIS ───────────────────────
//
// The ruling says so out loud: "a banner that gates GA4 but lets the attribution cookie set on
// first paint is not consent, it is a banner ... the defect is ordering at runtime". A grep for
// "consent" in google-analytics.tsx passes whether or not the tag actually waits. So this file does
// not read the source. It EXECUTES the real head string — the exact bytes the root layout ships —
// in a real DOM, with a real `document.cookie`, and then asks the only question that matters:
//
//     did a script element pointing at googletagmanager.com get appended, or did it not?
//
// That is the same instrument lib/theme/mode.test.ts uses on the pre-paint bootstrap, and for the
// same reason: the string is the artifact, so the string is what gets run.
//
// The edge half of the same ordering arm (the `fq_attr` write in proxy.ts) is proved the same way
// in proxy-consent.test.ts, by running the real proxy and reading its Set-Cookie headers.

const GA_ID = 'G-TESTID0001'
const TAG_SELECTOR = 'script[src*="googletagmanager.com"]'

/** Clear every cookie jsdom currently holds, so each case starts from a real blank. */
function clearCookies(): void {
  for (const pair of document.cookie.split(';')) {
    const name = pair.split('=')[0]?.trim()
    if (name) document.cookie = `${name}=; path=/; max-age=0`
  }
}

/** Put the DOM into a scenario, then run the REAL head script against it. */
function runBootstrap(opts: { choice?: ConsentChoice; priorConsentRegion?: boolean }): {
  tagLoaded: boolean
  loader: (() => void) | undefined
} {
  clearCookies()
  document.head.querySelectorAll(TAG_SELECTOR).forEach((n) => n.remove())
  delete (window as { __fqGa?: unknown }).__fqGa
  ;(window as { dataLayer?: unknown }).dataLayer = undefined
  if (opts.choice) document.cookie = `${CONSENT_COOKIE}=${opts.choice}; path=/`
  if (opts.priorConsentRegion) document.cookie = `${CONSENT_REGION_COOKIE}=1; path=/`
  new Function(gaBootstrapScript(GA_ID))()
  return {
    tagLoaded: document.head.querySelector(TAG_SELECTOR) !== null,
    loader: (window as { __fqGa?: () => void }).__fqGa,
  }
}

beforeEach(clearCookies)
afterEach(() => {
  clearCookies()
  document.head.querySelectorAll(TAG_SELECTOR).forEach((n) => n.remove())
})

describe('the law', () => {
  it('an un-decided visitor OUTSIDE the prior-consent region is allowed, exactly as before OWN-061', () => {
    expect(analyticsAllowed({ choice: null, priorConsentRegion: false })).toBe(true)
    expect(shouldAskForConsent({ choice: null, priorConsentRegion: false })).toBe(false)
  })

  it('an un-decided visitor INSIDE it is not allowed, and is asked', () => {
    expect(analyticsAllowed({ choice: null, priorConsentRegion: true })).toBe(false)
    expect(shouldAskForConsent({ choice: null, priorConsentRegion: true })).toBe(true)
  })

  it('a recorded choice wins in both regions, and ends the asking', () => {
    for (const priorConsentRegion of [true, false]) {
      expect(analyticsAllowed({ choice: 'granted', priorConsentRegion })).toBe(true)
      expect(analyticsAllowed({ choice: 'denied', priorConsentRegion })).toBe(false)
      expect(shouldAskForConsent({ choice: 'granted', priorConsentRegion })).toBe(false)
      expect(shouldAskForConsent({ choice: 'denied', priorConsentRegion })).toBe(false)
    }
  })

  it('only the two literal values are a choice — a junk cookie is "not decided", never "granted"', () => {
    expect(parseConsentChoice('granted')).toBe('granted')
    expect(parseConsentChoice('denied')).toBe('denied')
    for (const junk of ['', 'true', '1', 'GRANTED', 'yes', null, undefined]) {
      expect(parseConsentChoice(junk)).toBeNull()
    }
  })
})

describe('the region', () => {
  it('covers the EU-27, the three non-EU EEA states and the UK', () => {
    expect(PRIOR_CONSENT_COUNTRIES).toHaveLength(31)
    for (const cc of ['DE', 'FR', 'IE', 'GB', 'NO', 'IS', 'LI']) {
      expect(requiresPriorConsent(cc), cc).toBe(true)
    }
  })

  it('does not cover the places the product actually lives, so their default is untouched', () => {
    for (const cc of ['US', 'CA', 'MX', 'AU', 'JP', 'BR']) {
      expect(requiresPriorConsent(cc), cc).toBe(false)
    }
  })

  it('an ABSENT country is outside the region — the header is missing in dev, never on the edge', () => {
    expect(requiresPriorConsent(null)).toBe(false)
    expect(requiresPriorConsent(undefined)).toBe(false)
    expect(requiresPriorConsent('')).toBe(false)
  })

  it('is case- and whitespace-insensitive, because a header is not a typed value', () => {
    expect(requiresPriorConsent('de')).toBe(true)
    expect(requiresPriorConsent(' gb ')).toBe(true)
  })
})

describe('🔴 the GA4 tag does not reach the wire before a choice is recorded', () => {
  it('EU/UK visitor, no choice: NOTHING is appended', () => {
    const { tagLoaded } = runBootstrap({ priorConsentRegion: true })
    expect(tagLoaded, 'gtag.js loaded for a visitor who was never asked').toBe(false)
  })

  it('EU/UK visitor who declined: NOTHING is appended', () => {
    const { tagLoaded } = runBootstrap({ priorConsentRegion: true, choice: 'denied' })
    expect(tagLoaded).toBe(false)
  })

  it('EU/UK visitor who allowed: the tag loads, configured exactly as ADR-048 requires', () => {
    const { tagLoaded } = runBootstrap({ priorConsentRegion: true, choice: 'granted' })
    expect(tagLoaded).toBe(true)
    const config = ((window as { dataLayer?: unknown[] }).dataLayer ?? []).map((a) => Array.from(a as ArrayLike<unknown>))
    const cfg = config.find((args) => args[0] === 'config')
    expect(cfg?.[1]).toBe(GA_ID)
    expect(cfg?.[2]).toMatchObject({
      anonymize_ip: true,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    })
  })

  it('NO REGRESSION: a visitor outside the region with no choice still gets the tag', () => {
    const { tagLoaded } = runBootstrap({})
    expect(tagLoaded, 'the existing opt-out default was silently changed').toBe(true)
  })

  it('a visitor outside the region who declined gets nothing — declining works everywhere', () => {
    expect(runBootstrap({ choice: 'denied' }).tagLoaded).toBe(false)
  })

  it('agrees with analyticsAllowed across the whole matrix, so the string cannot drift from the law', () => {
    for (const priorConsentRegion of [true, false]) {
      for (const choice of ['granted', 'denied', undefined] as const) {
        const law = analyticsAllowed({ choice: choice ?? null, priorConsentRegion })
        const ran = runBootstrap({ choice, priorConsentRegion })
        expect(ran.tagLoaded, `head script disagrees with the law for ${choice}/${priorConsentRegion}`).toBe(law)
      }
    }
  })
})

describe('the gtag.js tag waits for the page to load (2026-11-17)', () => {
  it('queues the config at once but appends the script only on load, once', () => {
    const ready = Object.getOwnPropertyDescriptor(document, 'readyState')
    Object.defineProperty(document, 'readyState', { configurable: true, get: () => 'loading' })
    try {
      const { tagLoaded } = runBootstrap({})
      expect(tagLoaded, 'the tag waits while the page is still loading').toBe(false)
      expect(Array.isArray((window as { dataLayer?: unknown[] }).dataLayer), 'the gtag queue is filled at once').toBe(true)
      window.dispatchEvent(new Event('load'))
      window.dispatchEvent(new Event('load'))
      expect(document.head.querySelectorAll(TAG_SELECTOR)).toHaveLength(1)
    } finally {
      if (ready) Object.defineProperty(document, 'readyState', ready)
      else delete (document as { readyState?: unknown }).readyState
    }
  })
})

describe('the loader is one function, defined once, callable twice', () => {
  it('is exposed even when the answer was no, so accepting later starts GA without a reload', () => {
    const { tagLoaded, loader } = runBootstrap({ priorConsentRegion: true })
    expect(tagLoaded).toBe(false)
    expect(typeof loader).toBe('function')
    loader!()
    expect(document.head.querySelector(TAG_SELECTOR)).not.toBeNull()
  })

  it('is idempotent — calling it again never appends a second tag', () => {
    const { loader } = runBootstrap({ priorConsentRegion: true })
    loader!()
    loader!()
    loader!()
    expect(document.head.querySelectorAll(TAG_SELECTOR)).toHaveLength(1)
  })

  it('honours the staff opt-out flag before the first config call', () => {
    localStorage.setItem('freq-ga-optout', '1')
    try {
      runBootstrap({ choice: 'granted' })
      expect((window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`]).toBe(true)
    } finally {
      localStorage.removeItem('freq-ga-optout')
      delete (window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`]
    }
  })

  it('switches GA off for an automated browser (navigator.webdriver) before the first config call', () => {
    Object.defineProperty(navigator, 'webdriver', { value: true, configurable: true })
    try {
      runBootstrap({ choice: 'granted' })
      expect((window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`]).toBe(true)
    } finally {
      delete (navigator as unknown as { webdriver?: unknown }).webdriver
      delete (window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`]
    }
  })

  it('switches GA off on a bot screen size (LIVE-4849)', () => {
    const real = { width: window.screen.width, height: window.screen.height }
    Object.defineProperty(window.screen, 'width', { value: 1280, configurable: true })
    Object.defineProperty(window.screen, 'height', { value: 1200, configurable: true })
    try {
      runBootstrap({ choice: 'granted' })
      expect((window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`]).toBe(true)
    } finally {
      Object.defineProperty(window.screen, 'width', { value: real.width, configurable: true })
      Object.defineProperty(window.screen, 'height', { value: real.height, configurable: true })
      delete (window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`]
    }
  })

  it('leaves GA on for a person (no webdriver flag)', () => {
    runBootstrap({ choice: 'granted' })
    expect((window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`]).not.toBe(true)
  })
})

describe('withdrawal clears the storage the permission paid for', () => {
  it('names the attribution cookies and every GA cookie present', () => {
    const jar = '_ga=GA1.1.x; _ga_G12345=GS1.1.y; fq_attr=%7B%7D; fq_src=referral; sb-access-token=keepme'
    const cleared = cookiesToClearOnWithdrawal(jar)
    expect(cleared).toEqual(expect.arrayContaining(['fq_attr', 'fq_src', '_ga', '_ga_G12345']))
    expect(cleared, 'the session cookie is essential and must never be cleared').not.toContain('sb-access-token')
  })
})

describe('SCAN-838: a redacted path carries a generic page_title', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
    document.title = ''
  })

  function configArgs(): Record<string, unknown> | undefined {
    const calls = ((window as { dataLayer?: unknown[] }).dataLayer ?? []).map((a) => Array.from(a as ArrayLike<unknown>))
    return calls.find((args) => args[0] === 'config')?.[2] as Record<string, unknown> | undefined
  }
  function setArgs(): Record<string, unknown> | undefined {
    const calls = ((window as { dataLayer?: unknown[] }).dataLayer ?? []).map((a) => Array.from(a as ArrayLike<unknown>))
    return calls.find((args) => args[0] === 'set')?.[1] as Record<string, unknown> | undefined
  }

  it('a Journey page: the slug leaves page_location AND the name leaves page_title', () => {
    window.history.replaceState(null, '', '/journeys/grief-walks')
    document.title = 'Grief Walks · Frequency'
    runBootstrap({})
    const cfg = configArgs()
    expect(cfg?.page_location).toBe(`${location.origin}/journeys/[slug]`)
    expect(cfg?.page_title).toBe(REDACTED_PAGE_TITLE)
    expect(cfg?.page_title).not.toContain('Grief')
    // Later hits on the same page read the set parameter, not document.title.
    expect(setArgs()?.page_title).toBe(REDACTED_PAGE_TITLE)
  })

  it('a plain page keeps its own title', () => {
    window.history.replaceState(null, '', '/pricing')
    document.title = 'Pricing · Frequency'
    runBootstrap({})
    expect(configArgs()?.page_title).toBe('Pricing · Frequency')
  })
})

// ── THE BROWSER TWINS (SCAN-1243) ────────────────────────────────────────────────────────────────
//
// The head script carries three rules as source text. They are string literals, never a function's
// own `toString()`, because the nonce-based script policy allows this script by hash and the hash is
// taken in the proxy's bundle while the page renders the script from another: a printed function
// came out differently in each and the hash never matched (measured 2026-11-23). A literal can
// drift from the rule it restates, so each twin is RUN here beside the real function.
describe('the head script holds its rules as literals that match the real functions', () => {
  const twin = <T>(source: string): T => new Function(`return (${source})`)() as T

  it('the consent parser', async () => {
    const { PARSE_CONSENT_CHOICE_BROWSER_SOURCE } = await import('./cookie-consent')
    const browser = twin<(raw: unknown) => unknown>(PARSE_CONSENT_CHOICE_BROWSER_SOURCE)
    for (const raw of ['granted', 'denied', '', 'GRANTED', 'yes', '1', null, undefined]) {
      expect(browser(raw), String(raw)).toBe(parseConsentChoice(raw as string | null | undefined))
    }
  })

  it('the law', async () => {
    const { ANALYTICS_ALLOWED_BROWSER_SOURCE } = await import('./cookie-consent')
    const browser = twin<typeof analyticsAllowed>(ANALYTICS_ALLOWED_BROWSER_SOURCE)
    for (const choice of ['granted', 'denied', null] as const) {
      for (const priorConsentRegion of [true, false]) {
        const state = { choice, priorConsentRegion }
        expect(browser(state), JSON.stringify(state)).toBe(analyticsAllowed(state))
      }
    }
  })

  it('the attribution query', async () => {
    const { PIXEL_SAFE_ATTRIBUTION_QUERY_BROWSER_SOURCE, pixelSafeAttributionQuery } = await import('@/lib/analytics/sanitize')
    const browser = twin<typeof pixelSafeAttributionQuery>(PIXEL_SAFE_ATTRIBUTION_QUERY_BROWSER_SOURCE)
    const uuid = 'ab12cd34-1234-4567-890a-0123456789ab'
    const click = 'A'.repeat(24)
    const cases = [
      '',
      '?',
      '?q=private+search&name=Daniel',
      '?utm_source=email&utm_medium=email',
      '?utm_source=EMAIL&utm_medium=Email&utm_campaign=12345',
      '?utm_source=qr_scan&utm_medium=qr&utm_id=77',
      '?utm_source=partner&utm_medium=referral',
      '?utm_source=google&utm_medium=cpc&gclid=' + click,
      '?utm_source=instagram&utm_medium=social&utm_campaign=' + uuid,
      '?utm_source=facebook&utm_medium=social&utm_id=' + uuid,
      '?utm_source=frequency&utm_medium=email&utm_campaign=email-ab12cd34',
      '?utm_source=frequency&utm_medium=email&utm_campaign=email-ab12cd34-private',
      '?utm_source=frequency&utm_medium=email&utm_id=email-ab12cd34',
      '?utm_source=google&utm_medium=cpc&utm_campaign=email-ab12cd34',
      '?utm_source=google&utm_medium=email',
      '?utm_source=newsletter&utm_medium=blast&utm_campaign=mind-body-spirit',
      '?utm_campaign=' + uuid,
      '?utm_campaign=' + '9'.repeat(32),
      '?utm_campaign=' + '9'.repeat(33),
      '?utm_campaign=person%40example.test',
      '?gclid=short',
      '?gclid=' + click + '&dclid=' + click + '&gbraid=' + click + '&wbraid=' + click,
      '?gclid=' + 'A'.repeat(201),
      '?gclid=' + click + '%20x',
      '?utm_source=email&utm_source=google&utm_medium=email',
    ]
    for (const search of cases) expect(browser(search), search).toBe(pixelSafeAttributionQuery(search))
  })

  it('and nothing in the script is printed from a function, so every bundle builds the same bytes', async () => {
    const { ANALYTICS_ALLOWED_BROWSER_SOURCE, PARSE_CONSENT_CHOICE_BROWSER_SOURCE } = await import('./cookie-consent')
    const { PIXEL_SAFE_ATTRIBUTION_QUERY_BROWSER_SOURCE } = await import('@/lib/analytics/sanitize')
    const script = gaBootstrapScript(GA_ID, true)
    expect(script).toContain(
      `var law=(${ANALYTICS_ALLOWED_BROWSER_SOURCE}),parse=(${PARSE_CONSENT_CHOICE_BROWSER_SOURCE}),query=(${PIXEL_SAFE_ATTRIBUTION_QUERY_BROWSER_SOURCE});`,
    )
    // A printed function would carry this file's own formatting or a bundler's; the literals carry neither.
    expect(script).not.toContain(analyticsAllowed.toString())
  })
})
