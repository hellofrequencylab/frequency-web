'use client'

import { useEffect } from 'react'
import type { SiteLook } from '@/lib/theme/site-style'
import type { SiteSkinName } from './site-skin-css'

// THE SKIN SHEET, SENT ONCE (LIVE-2694). A server component's <style> rides the page HTML AND the RSC flight
// payload, so a Site page carried its theme skin twice (about 29 KB gzip on aidentyack.com, LIVE-1862's
// measurement). This client component writes the sheet during server rendering only: its props are the theme
// name and three look flags, and the CSS itself is read from site-skin-css.ts inside an `import.meta.env.SSR`
// branch, which Turbopack removes from the browser bundle. In the browser it reuses the sheet the server
// already wrote (same text, so hydration matches). If there is none to reuse (a soft navigation to a page
// wearing another theme), the page reloads so the server writes it rather than showing an unstyled page.

const RELOADED = 'fq-site-skin-reload'

type Look = Pick<Partial<SiteLook>, 'corners' | 'spacing' | 'header'>

export function skinKey(theme: SiteSkinName | undefined, look: Look): string {
  return [theme ?? 'house', look.corners ? 'c' : '', look.spacing ? 's' : '', look.header ? 'h' : ''].join(':')
}

// The SSR branch is the only reference to the sheets, so the browser bundle never holds them. Vitest runs this
// file as plain ESM, where that require cannot load TypeScript: there the sheet starts empty and a test that
// reads the CSS hands it in with setServerSheetForTests.
let serverSheet: ((theme: SiteSkinName | undefined, look: Look) => string) | null = import.meta.env.SSR && !process.env.VITEST
  ? (theme, look) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- kept out of the browser bundle by the SSR branch
      const { siteSkinCss } = require('./site-skin-css') as typeof import('./site-skin-css')
      return siteSkinCss(theme, look)
    }
  : null

/** Tests only (see serverSheet). */
export function setServerSheetForTests(sheet: typeof serverSheet): void {
  serverSheet = sheet
}

function pageCss(key: string): string | null {
  if (typeof document === 'undefined') return null
  for (const el of document.querySelectorAll('style[data-site-skin]')) {
    if (el.getAttribute('data-site-skin') === key) return el.textContent
  }
  return null
}

export function SiteSkinStyle({ theme, corners, spacing, header }: { theme?: SiteSkinName } & Look) {
  const look = { corners, spacing, header }
  const key = skinKey(theme, look)
  const css = serverSheet?.(theme, look) ?? pageCss(key)
  useEffect(() => {
    // Once per tab, so a sheet that never arrives can never loop the page.
    if (css !== null) return
    try {
      if (sessionStorage.getItem(RELOADED) === key) return
      sessionStorage.setItem(RELOADED, key)
    } catch {
      return
    }
    window.location.reload()
  }, [css, key])
  // Text children, never innerHTML: the browser copy is set as text, so nothing on the page is re-read as markup.
  return <style data-site-skin={key} suppressHydrationWarning>{css ?? ''}</style>
}
