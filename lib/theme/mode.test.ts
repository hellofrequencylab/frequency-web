// @vitest-environment jsdom
//
// ── THE MODE LAW: MEMBER SURFACES ARE LIGHT (ADR-2033, owner 2026-12-22) ─────────────────────
//
// "I want all apps and pages on the member surfaces to be light theme. Dark theme for marketing
// pages." Marketing is dark by its Stage surface, not by `.dark`, so the law here is one line: the
// `.dark` class never survives the pre-paint bootstrap, for any viewer, on any path, whatever they
// once stored. These tests EXECUTE the real exported bootstrap string in a DOM across every input the
// old law used to branch on (stored choice, OS preference, account marker, path, width) and assert the
// answer is light on all of them, so a branch that brings dark back fails here.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  ACCOUNT_COOKIE,
  SKIN_STORAGE_KEY,
  THEME_BOOTSTRAP_SCRIPT,
  THEME_COLOR_LIGHT,
  hasAccountSignal,
} from './mode'
import { DESIGN_PREVIEW_KEY } from './design'

interface Scenario {
  stored: string | null
  systemDark: boolean
  hasAccount: boolean
  pathname: string
  viewportWidth: number
}

/** Put the DOM into a scenario (with `.dark` already on <html>), then run the REAL bootstrap string. */
function runBootstrap(s: Scenario): { dark: boolean; themeColor: string | null } {
  window.localStorage.clear()
  if (s.stored !== null) window.localStorage.setItem('freq-theme', s.stored)
  window.history.replaceState({}, '', s.pathname)
  document.cookie = `${ACCOUNT_COOKIE}=; max-age=0; path=/`
  if (s.hasAccount) document.cookie = `${ACCOUNT_COOKIE}=1; path=/`
  Object.defineProperty(window, 'innerWidth', { value: s.viewportWidth, configurable: true })
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (q: string) => ({
      matches: q.includes('prefers-color-scheme') ? s.systemDark : false,
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }),
  })

  // A stale class from an old tab or a cached document: the bootstrap must take it off.
  document.documentElement.className = 'dark'
  document.head.querySelector('meta[name="theme-color"]')?.remove()

  new Function(THEME_BOOTSTRAP_SCRIPT)()

  return {
    dark: document.documentElement.classList.contains('dark'),
    themeColor: document.head.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? null,
  }
}

const ORIGINAL_MATCH_MEDIA = Object.getOwnPropertyDescriptor(window, 'matchMedia')
const ORIGINAL_INNER_WIDTH = Object.getOwnPropertyDescriptor(window, 'innerWidth')

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  if (ORIGINAL_MATCH_MEDIA) Object.defineProperty(window, 'matchMedia', ORIGINAL_MATCH_MEDIA)
  if (ORIGINAL_INNER_WIDTH) Object.defineProperty(window, 'innerWidth', ORIGINAL_INNER_WIDTH)
  document.cookie = `${ACCOUNT_COOKIE}=; max-age=0; path=/`
  window.history.replaceState({}, '', '/')
})

describe('every member surface is light, for everyone', () => {
  const stored = [null, 'light', 'dark', 'system']
  const paths = ['/feed', '/admin', '/settings', '/discover', '/join', '/spaces/hq', '/pricing']
  const scenarios: Scenario[] = []
  for (const st of stored)
    for (const systemDark of [false, true])
      for (const hasAccount of [false, true])
        for (const pathname of paths)
          for (const viewportWidth of [390, 1440]) scenarios.push({ stored: st, systemDark, hasAccount, pathname, viewportWidth })

  it(`covers the whole old input space (${scenarios.length} combinations)`, () => {
    expect(scenarios.length).toBe(4 * 2 * 2 * paths.length * 2)
  })

  it('a member who chose dark, on a dark phone, signed in, still renders light everywhere', () => {
    for (const s of scenarios) {
      const out = runBootstrap(s)
      expect(out.dark, JSON.stringify(s)).toBe(false)
      expect(out.themeColor, JSON.stringify(s)).toBe(THEME_COLOR_LIGHT)
    }
  })

  it('does not erase what a member once stored (it is only no longer read)', () => {
    runBootstrap({ stored: 'dark', systemDark: false, hasAccount: true, pathname: '/feed', viewportWidth: 1440 })
    expect(window.localStorage.getItem('freq-theme')).toBe('dark')
  })
})

describe('the bootstrap keeps its other jobs', () => {
  it('applies a stored skin preview to <html>', () => {
    window.localStorage.setItem(SKIN_STORAGE_KEY, 'midnight')
    document.documentElement.removeAttribute('data-skin')
    new Function(THEME_BOOTSTRAP_SCRIPT)()
    expect(document.documentElement.getAttribute('data-skin')).toBe('midnight')
    document.documentElement.removeAttribute('data-skin')
  })

  it('ignores ?design= and clears a stuck preview key (SCAN-850)', () => {
    window.localStorage.setItem(DESIGN_PREVIEW_KEY, 'dawn')
    window.history.replaceState({}, '', '/?design=dawn')
    document.documentElement.setAttribute('data-design', 'frequency')
    new Function(THEME_BOOTSTRAP_SCRIPT)()
    expect(document.documentElement.getAttribute('data-design')).toBe('frequency')
    expect(window.localStorage.getItem(DESIGN_PREVIEW_KEY)).toBeNull()
  })

  it('survives a storage jar that throws', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('blocked')
      },
    })
    expect(() => new Function(THEME_BOOTSTRAP_SCRIPT)()).not.toThrow()
    if (original) Object.defineProperty(window, 'localStorage', original)
  })
})

describe('the account marker (presentational only)', () => {
  it('reads the marker as a whole cookie name, never a substring', () => {
    expect(hasAccountSignal(`${ACCOUNT_COOKIE}=1`)).toBe(true)
    expect(hasAccountSignal(`a=b; ${ACCOUNT_COOKIE}=1; c=d`)).toBe(true)
    expect(hasAccountSignal(`x${ACCOUNT_COOKIE}=1`)).toBe(false)
    expect(hasAccountSignal(`${ACCOUNT_COOKIE}=10`)).toBe(false)
    expect(hasAccountSignal(null)).toBe(false)
  })
})
