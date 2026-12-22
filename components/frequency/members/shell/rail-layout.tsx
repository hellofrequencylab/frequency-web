'use client'

// THE RAIL GRID (Members.dc.html; README §Layout, "Rail resize and collapse").
//
//   <L> minmax(0,1fr) <R>, gap 56, padding 44/40/160. The 2026-10-14 export made each rail
//   INDEPENDENT: its own width (left248/right288, 220-320), its own collapse state and its own scroll (the
//   proportional scroll sync is gone; each scroll area contains its own overscroll). A collapsed rail
//   is the 76px micro rail. Each rail has a 12px handle on its inner edge: a round chevron that
//   toggles collapse, then a hairline you drag to resize (below 150px collapses, double-click
//   toggles). The member's choice persists as { l, r, lc, rc } (`fq-feed-rails-v2`, read through from
//   the old shared-width `fq-feed-rails` { w, lc, rc }); `null` means "auto by viewport", which CSS
//   resolves (members-shell.css) so the first paint is right before this island hydrates. Every
//   micro item shows a fixed tooltip beside the rail, hidden on scroll.
//
// The rail CONTENT is server-rendered and passed in; this island owns only the geometry. Which rails a
// route gets is the shell's existing decision (railFor / leftRailFor / chrome overrides), unchanged.

import { usePathname, useSearchParams } from 'next/navigation'
import { decodeRailPreferences } from '@/lib/layout/rail-preferences'
import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  railFor,
  leftRailFor,
  mergeChrome,
  isFullViewportEditor,
  isFullWidthEditor,
  isJourneyMode,
  journeyRailPlan,
  type ChromeOverrides,
} from '@/lib/layout/page-chrome'
import { PageAdminProvider } from '@/components/layout/page-admin-context'
import { EntityLayoutMount } from '@/components/entity-blocks/profile-layout-context'
import { LazyAdminBar } from '@/components/layout/admin-bar/lazy-admin-bar'
import type { AdminBarState } from '@/components/layout/admin-bar/admin-bar'
import type { AppOverrides } from '@/lib/apps/overrides'
import type { Capability } from '@/lib/core/capabilities'
import type { WebRole } from '@/lib/core/roles'
import type { StaffRole } from '@/lib/staff'
import type { CommunityRole } from '@/components/sidebar/right-sidebar'
import { isConsoleRoute, isSpaceOwnerConsole } from '@/lib/nav/console-route'

interface RailFaces {
  full: React.ReactNode
  micro: React.ReactNode
  tab: React.ReactNode
}

// v3 (owner, 2026-12-22): the right rail starts COLLAPSED for every member and only a member who opens it
// gets it open next time. The v2 store carried `rc: false` for anyone who had ever dragged or opened the
// right rail under the old open-by-default rule, so v3 keeps every width and the left choice from v2 and
// drops only its `rc`: everyone starts collapsed once, then the store remembers what they leave it on.
const KEY = 'fq-feed-rails-v3'
const V2_KEY = 'fq-feed-rails-v2'
const OLD_KEY = 'fq-feed-rails'
const MICRO = 76
const MIN_W = 220
const MAX_W = 320
const DEFAULT_W = 248
/** The right rail starts wider than the left (owner, 2026-10-14, SCAN-897): its panels carry more, and at an even
 *  248/248 split the Feed read lopsided. Mirrors --fqm-r in members-shell.css. */
const DEFAULT_R = 288

type Side = 'L' | 'R'
type Tip = { text: string; sub: string; side: Side; y: number; x: number } | null

// The member's rail choice, one store for the page: read once from localStorage (the prototype's
// key), `null` everywhere meaning "auto". The server snapshot is the auto state, so the first paint
// matches the CSS defaults and a stored choice applies on hydration.
type Rails = { l: number | null; r: number | null; lc: boolean | null; rc: boolean | null }
const AUTO: Rails = { l: null, r: null, lc: null, rc: null }
let rails: Rails | null = null
const railSubs = new Set<() => void>()
function readRails(): Rails {
  try {
    const now = localStorage.getItem(KEY)
    if (now) return decodeRailPreferences(now)
    return { ...decodeRailPreferences(localStorage.getItem(V2_KEY) || localStorage.getItem(OLD_KEY)), rc: null }
  } catch {
    return AUTO
  }
}
function railsSnapshot(): Rails {
  if (!rails) rails = readRails()
  return rails
}
function serverRails(): Rails {
  return AUTO
}
function subscribeRails(f: () => void) {
  railSubs.add(f)
  return () => {
    railSubs.delete(f)
  }
}
function setRails(next: Rails) {
  rails = next
  railSubs.forEach((f) => f())
}

// THE SPACE OWNER CONSOLE (SCAN-909). A Space profile at `?panel=manage` is the owner's in-place
// console: the right rail's member panels (the viewer's own streak, Zaps and goals) have no place
// beside it, so the rail stamps `data-owner-console` and members-shell.css stands those panels down
// (right-rail.tsx marks them `data-rail-member`; the rule is lib/nav/console-route.ts). The query is
// read in its own Suspense boundary, so a search-param read never bails a page out of its server render.
function OwnerConsoleProbe({ pathname, onChange }: { pathname: string; onChange: (on: boolean) => void }) {
  const panel = useSearchParams()?.get('panel') ?? null
  const on = isSpaceOwnerConsole(pathname, panel)
  useEffect(() => onChange(on), [on, onChange])
  return null
}

function mode(v: boolean | null): 'auto' | 'micro' | 'full' {
  return v === null ? 'auto' : v ? 'micro' : 'full'
}

/** The RIGHT rail has no "auto" (owner, 2026-12-22: "Right rail collapsed should be default for every user.
 *  If they leave it open on close, it remembers."). Unset means collapsed at every width, so the server's
 *  first paint is already the strip and the centre column takes the room; a member's stored open wins. */
function rightDefault(m: 'auto' | 'micro' | 'full'): 'micro' | 'full' {
  return m === 'auto' ? 'micro' : m
}

export function FqRailLayout({
  left,
  right,
  footer,
  chromeOverrides,
  admin,
  journeyV3 = false,
  children,
}: {
  left: RailFaces
  right: RailFaces | null
  footer: React.ReactNode
  chromeOverrides?: ChromeOverrides
  admin: {
    role: CommunityRole | null
    staffRole: StaffRole | null
    webRole: WebRole
    caps: Capability[]
    appOverrides?: AppOverrides
  }
  /** This viewer gets the rebuilt Journey views (lib/journeys/v3.ts): rails follow journeyRailPlan. */
  journeyV3?: boolean
  children: React.ReactNode
}) {
  const pathname = usePathname() ?? ''
  const cur = useSyncExternalStore(subscribeRails, railsSnapshot, serverRails)
  const { l, lc, rc } = cur
  const [drag, setDrag] = useState(false)
  const [tip, setTip] = useState<Tip>(null)
  const [settings, setSettings] = useState<AdminBarState>({ open: false, width: 288, resizing: false })
  const [ownerConsole, setOwnerConsole] = useState(false)
  // Journey mode folds the right rail on arrival (lib/layout/page-chrome.ts isJourneyMode). The
  // chevron opens it for this page only (keyed by pathname, so it folds again on the next page): the
  // member's stored rail choice is left alone, so every other page keeps it.
  const journeyMode = isJourneyMode(pathname)
  const [journeyRailOpenOn, setJourneyRailOpenOn] = useState<string | null>(null)
  // The rebuilt Journey views (JOURNEY_V3) start each rail per view (journeyRailPlan): a stored choice
  // wins except in Focus, which always starts micro and opens a rail for the visit only.
  const plan = journeyV3 ? journeyRailPlan(pathname) : null
  const [planOpen, setPlanOpen] = useState<{ on: string; L: boolean; R: boolean } | null>(null)
  const planMode = (side: Side): 'auto' | 'micro' | 'full' => {
    if (!plan) return mode(side === 'L' ? lc : rc)
    const stored = side === 'L' ? lc : rc
    if (!plan.forced && stored !== null) return mode(stored)
    if (planOpen?.on === pathname && planOpen[side]) return 'full'
    return (side === 'L' ? plan.left : plan.right) === 'micro' ? 'micro' : 'auto'
  }
  const lMode = planMode('L')
  const rMode = rightDefault(plan ? planMode('R') : journeyMode ? (journeyRailOpenOn === pathname ? 'full' : 'micro') : mode(rc))
  const bodyRef = useRef<HTMLDivElement>(null)
  const endDrag = useRef<(() => void) | null>(null)

  const takeover = isFullViewportEditor(pathname, { journeyV3 })
  const edge = takeover || isFullWidthEditor(pathname) || isConsoleRoute(pathname)
  const showL = !edge && leftRailFor(pathname) === 'global'
  const showR = !edge && !!right && mergeChrome(railFor(pathname), chromeOverrides ?? {}, pathname) === 'global'
  const has = showL && showR ? 'lr' : showL ? 'l' : showR ? 'r' : 'none'
  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/')

  const save = useCallback((next: Rails) => {
    setRails(next)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      /* not persisted; the choice still holds for this visit */
    }
  }, [])

  // Is a rail micro right now? An explicit choice wins; otherwise the viewport decides.
  const microNow = (side: Side) => {
    const m = side === 'L' ? lMode : rMode
    if (m !== 'auto') return m === 'micro'
    return window.innerWidth < (side === 'L' ? 960 : 1240)
  }

  const toggle = (side: Side) => {
    if (plan && (plan.forced || (side === 'L' ? lc : rc) === null) && (side === 'L' ? plan.left : plan.right) === 'micro') {
      // A view that starts this rail micro opens it for the visit only; the stored choice is left alone.
      setPlanOpen((o) => {
        const cur = o?.on === pathname ? o : { on: pathname, L: false, R: false }
        return { ...cur, [side]: !cur[side] }
      })
      return
    }
    if (side === 'R' && journeyMode && !plan) {
      setJourneyRailOpenOn((on) => (on === pathname ? null : pathname))
      return
    }
    const next = !microNow(side)
    save({ ...cur, [side === 'L' ? 'lc' : 'rc']: next })
  }

  const startDrag = (side: Side) => (e: React.PointerEvent) => {
    e.preventDefault()
    const x0 = e.clientX
    const wk = side === 'L' ? 'l' : 'r'
    const ck = side === 'L' ? 'lc' : 'rc'
    const w0 = cur[wk] ?? (side === 'L' ? DEFAULT_W : DEFAULT_R)
    let live: Rails = cur
    setDrag(true)
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0
      const raw = side === 'L' ? w0 + dx : w0 - dx
      live = raw < 150 ? { ...live, [ck]: true } : { ...live, [wk]: Math.max(MIN_W, Math.min(MAX_W, Math.round(raw))), [ck]: false }
      setRails(live)
    }
    const up = () => {
      endDrag.current?.()
      setDrag(false)
      save(live)
    }
    endDrag.current = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      endDrag.current = null
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  useEffect(() => () => endDrag.current?.(), [])

  // The header's wordmark sits over the left rail at the rail's width (README §1 Logo): the kit sizes
  // the header's first column and the logo by --fq-rail, so the member's rail width feeds it (never
  // under 200px, so a micro rail keeps a readable wordmark).
  useEffect(() => {
    const root = bodyRef.current?.closest<HTMLElement>('[data-kit]')
    if (!root) return
    const apply = () => {
      if (!showL || window.innerWidth < 768) root.style.removeProperty('--fq-rail')
      else root.style.setProperty('--fq-rail', `${Math.max(microNow('L') ? MICRO : (l ?? DEFAULT_W), 200)}px`)
    }
    apply()
    window.addEventListener('resize', apply)
    return () => window.removeEventListener('resize', apply)
    // microNow reads lMode, which is listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showL, l, lMode])

  // A scroll hides the tooltip (README: "Hide it on mouse-leave and on scroll"). The rails no longer
  // follow the page (the 2026-10-14 export dropped the proportional scroll sync).
  useEffect(() => {
    if (!tip) return
    const hide = () => setTip(null)
    window.addEventListener('scroll', hide, { passive: true, capture: true })
    return () => window.removeEventListener('scroll', hide, { capture: true })
  }, [tip])

  // Micro items carry data-tip / data-tip-sub; one delegated listener per rail draws the tooltip.
  const onOver = (side: Side) => (e: React.MouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]')
    if (!el) return
    const r = el.getBoundingClientRect()
    setTip({
      text: el.dataset.tip ?? '',
      sub: el.dataset.tipSub ?? '',
      side,
      y: r.top + r.height / 2,
      x: side === 'L' ? r.right + 12 : window.innerWidth - r.left + 12,
    })
  }
  const onOut = (e: React.MouseEvent) => {
    const to = e.relatedTarget as HTMLElement | null
    if (!to || !to.closest?.('[data-tip]')) setTip(null)
  }
  // A micro item on the right rail opens the rail (README §3 Micro: "A click expands the rail").
  const onRightClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-fqm-expand]')) {
      if (plan?.forced) setPlanOpen((o) => ({ ...(o?.on === pathname ? o : { on: pathname, L: false }), on: pathname, R: true }))
      else save({ ...cur, rc: false })
    }
  }

  const chevron = (
    <svg viewBox="0 0 12 12" aria-hidden>
      <path d="M7.5 3 4.5 6 7.5 9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
  const handle = (side: Side) => (
    <div className="fqm-handle">
      <button type="button" className="fqm-chev" onClick={() => toggle(side)} aria-label={side === 'L' ? 'Fold or open the left rail' : 'Fold or open the right rail'} title="Collapse or expand rail">
        {chevron}
      </button>
      <div
        className="fqm-drag"
        aria-hidden
        title="Drag to resize · double-click to collapse"
        onPointerDown={startDrag(side)}
        onDoubleClick={() => toggle(side)}
      />
    </div>
  )

  // The settings panel (AdminBar) is open: the body reserves its width on the right (members-shell.css
  // `.fqm-body[data-panel]`), so the centre column shrinks to make room instead of sliding under it or
  // pushing the page past the viewport (SCAN-909).
  const panelOpen = settings.open && !isAdminRoute && !takeover
  const vars: Record<string, string> = {}
  if (cur.l !== null) vars['--fqm-l'] = `${cur.l}px`
  if (cur.r !== null) vars['--fqm-r'] = `${cur.r}px`
  if (panelOpen) vars['--fqm-panel'] = `${settings.width}px`
  const style = Object.keys(vars).length > 0 ? (vars as React.CSSProperties) : undefined

  return (
    <PageAdminProvider value={{ role: admin.role, staffRole: admin.staffRole, webRole: admin.webRole, caps: new Set(admin.caps), appOverrides: admin.appOverrides }}>
      <EntityLayoutMount>
        <div
          ref={bodyRef}
          className="fqm-body"
          data-has={has}
          data-l={lMode}
          data-r={rMode}
          data-journey-quiet={plan?.quietCounts ? '' : undefined}
          data-drag={drag ? '' : undefined}
          data-edge={edge ? '' : undefined}
          data-panel={panelOpen ? '' : undefined}
          data-owner-console={ownerConsole ? '' : undefined}
          style={style}
        >
          <Suspense fallback={null}>
            <OwnerConsoleProbe pathname={pathname} onChange={setOwnerConsole} />
          </Suspense>
          {showL && (
            <aside data-rail-column className="fqm-rail fqm-rail-l" aria-label="Your shortcuts" onMouseOver={onOver('L')} onMouseOut={onOut}>
              <div className="fqm-rail-scroll">
                <div className="fqm-full">{left.full}</div>
                <div className="fqm-micro">{left.micro}</div>
              </div>
              {left.tab}
              {handle('L')}
            </aside>
          )}
          <main id="main" tabIndex={-1} className="fqm-center" data-tour-anchor="content">
            {children}
          </main>
          {/* `data-rail-column` on BOTH rails is a camera hook, not styling (LIVE-457; RAIL_COLUMN_MASK
              in test/e2e/surfaces.ts): each rail is a sticky box of fixed size holding live lists, so
              the visual suite masks the box instead of photographing how many rows those lists held. */}
          {showR && right && (
            <aside data-rail-column className="fqm-rail fqm-rail-r" aria-label="Your community" onMouseOver={onOver('R')} onMouseOut={onOut} onClick={onRightClick}>
              {handle('R')}
              <div className="fqm-rail-scroll">
                <div className="fqm-full">{right.full}</div>
                <div className="fqm-micro">{right.micro}</div>
              </div>
              {right.tab}
            </aside>
          )}
          {!isAdminRoute && !takeover && (
            <div className="fqm-adminbar" style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: settings.open ? settings.width : 0 }}>
              <LazyAdminBar onStateChange={setSettings} />
            </div>
          )}
        </div>
      </EntityLayoutMount>
      {/* The footer follows the rail grid (LIVE-1154): the sticky rails ride the window bottom while the page
          scrolls and their docks come to rest on its top edge; an open mega panel rises over them. */}
      {!edge && footer}
      {/* A console route has no rails and no Vault dock (owner, 2026-12-01: "we don't need the vault footer
          menu on the console pages", LIVE-2633). The Vault is the member's own standing; the console is the
          operator's desk. The console top bar opens the same Vera panel as the member rail. */}
      {tip && (
        <div
          className="fqm-tip"
          role="tooltip"
          style={tip.side === 'L' ? { top: tip.y, left: tip.x } : { top: tip.y, right: tip.x }}
        >
          <b>{tip.text}</b>
          {tip.sub ? <small>{tip.sub}</small> : null}
        </div>
      )}
    </PageAdminProvider>
  )
}
