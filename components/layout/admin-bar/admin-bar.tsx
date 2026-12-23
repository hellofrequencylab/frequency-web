'use client'

import { askConfirm } from '@/lib/ui/ask'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import { Search, X } from 'lucide-react'
import { useSettingsPanel, useIsDesktop } from '@/components/layout/settings-panel'
import { hasUnpublishedWork, subscribeUnpublishedWork, UNPUBLISHED_WARNING } from '@/lib/layout/unpublished-work'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/field'
import { useDialogFocusTrap } from '@/components/ui/use-dialog-focus-trap'
import { AdminBarBody } from '@/components/layout/admin-bar/admin-bar-body'
import { OPEN_ADMIN_BAR, type OpenAdminBarDetail } from '@/components/admin/open-admin-bar'

// ── The panel TOP BAR (ADR-516 Phase E) ────────────────────────────────────────────────────────────────
// A real, NON-scrolling top bar at the very top of the panel: the search input + the close button, ABOVE
// the overflow-y-auto body. Because it is a flex sibling BEFORE the scroll region (never inside it),
// nothing can ever render above the search on scroll — the search bar IS the top of the rail. The query
// state lives in the parent AdminBar and is passed down so the body's results/filtering stay wired.
function AdminBarTopBar({
  query,
  onQueryChange,
  onClose,
  closeRef,
  unpublished = false,
}: {
  query: string
  onQueryChange: (value: string) => void
  onClose: () => void
  closeRef?: React.Ref<HTMLButtonElement>
  /** There is saved-but-unpublished work on the page behind this rail. Changes only how the close
   *  control READS, never what it does — closeGuarded already asks. Without it the only signal
   *  arrived as a confirm() AFTER the operator had committed to closing, which is a warning about a
   *  decision already made rather than a label on the control. */
  unpublished?: boolean
}) {
  return (
    <div className="flex items-center gap-2 border-b border-border bg-surface px-3 py-3">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
        <Input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            // Escape clears the query first (P7), stopping it before the chrome's window listener closes the bar.
            if (e.key === 'Escape' && query) {
              onQueryChange('')
              e.stopPropagation()
            }
          }}
          aria-label="Search settings"
          placeholder="Search settings"
          // The kit field (rounded-control, the calm focus halo, bg-surface, px-3 py-2); `pl-9` clears the
          // search glyph and is emitted after `px-3`, so it wins the left inset.
          className="pl-9"
        />
      </div>
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label={unpublished ? 'Close settings. You have unpublished changes' : 'Close settings'}
        title={unpublished ? 'You have changes that are not published yet' : undefined}
        className={cn(
          'relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-surface text-muted transition-colors hover:bg-surface-elevated hover:text-text motion-reduce:transition-none',
          unpublished && 'text-primary-strong',
        )}
      >
        <X className="h-5 w-5" aria-hidden />
        {/* A dot, not a count: the state is binary and the rail is dense. aria carries the meaning. */}
        {unpublished && (
          <span aria-hidden className="absolute right-1 top-1 h-2 w-2 rounded-pill bg-primary ring-2 ring-surface" />
        )}
      </button>
    </div>
  )
}

// ── The standardized admin bar (docs/ADMIN-RAIL.md Phase 2) ────────────────────
// ONE themed chrome element that merges the desktop settings slide-over (formerly
// SettingsDrawer) and the mobile full-screen sheet (formerly MobileSettingsSheet) into a
// single component. A shared core owns the open state, the stored trigger `detail`, the
// `open-admin-bar` listener, the shared settings BODY
// (useSettingsPanel) and the `hasContent` guard; a `useIsDesktop()` branch then renders:
//   • DESKTOP (lg+): a RESIZABLE `<aside>` that slides out over the right-rail column. By
//     default it sits at exactly the rail width, so it COVERS the rail and nothing reflows.
//     A grab handle on its LEFT edge widens it; the shell reads the live width (reported via
//     `onStateChange`) and sizes the rail column to match, so the MAIN CONTENT COMPRESSES as
//     the bar grows. Open + width persist in localStorage.
//   • MOBILE (< lg): a full-screen sheet rendered through `createPortal(sheet, document.body)`
//     so it escapes the `hidden lg:flex` rail column it is mounted inside and covers the
//     viewport. Same content, same `open-admin-bar` trigger.
//
// Its CONTENT comes from `useSettingsPanel()` — the manager/operator registry modules plus the
// operator "Page" group. QR & Share is NOT here (it split into QrShareDropdown). Tokens only.

const STORAGE_OPEN = 'freq-settings-open'
const STORAGE_WIDTH = 'freq-settings-width'
// The last typed-open DETAIL (scope + caps + spaceType + spaceFns), stored per-tab with the path it was
// opened on. On a hard refresh the CustomEvent that carried it is gone, so a Space rail (which resolves its
// apps from detail.spaceType) would come back EMPTY — the bar reported open while the panel rendered null,
// leaving the content squished with no rail (bug 1), and the rail never reloaded its functions (bug 3).
// Restoring the detail on hydrate rebuilds the scope so the rail repopulates. sessionStorage: same tab
// only, cleared when the tab closes; the modules still re-gate server-side, so a stale detail is fail-safe.
const STORAGE_DETAIL = 'freq-admin-detail'

// The rail-width floor (w-72 = 18rem = 288px): at rest the bar is exactly this, so it
// covers the rail and nothing moves. The cap keeps the body readable when widened; ARROW
// steps the keyboard resize.
const RAIL_WIDTH = 288
const MIN_WIDTH = RAIL_WIDTH
const MAX_WIDTH = 600
const WIDTH_STEP = 24

// The shell's right side-buffer (the content flex container's lg:px-8 = 2rem). The bar is
// painted this much WIDER than its logical width and offset right by the same amount, so its
// LEFT edge still aligns with the rail column while its RIGHT edge sits FLUSH to the viewport
// edge with no gap. Only the paint changes — the reported width is the logical width.
const RIGHT_BUFFER = 32

const clampWidth = (w: number) => Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(w)))

/** What the admin bar reports up so the shell can size the rail column to match. */
export interface AdminBarState {
  open: boolean
  width: number
  resizing: boolean
}

export function AdminBar({
  onStateChange,
  onListening,
}: {
  /** Reported up so the shell can size the rail column to the live desktop bar width. */
  onStateChange?: (state: AdminBarState) => void
  /** The lazy shell replays its queued trigger only after every mount effect is installed. */
  onListening?: () => void
}) {
  const [open, setOpen] = useState(false)
  // The pre-scoped detail a typed `open-admin-bar` dispatch carried (scope + caps). Undefined until a
  // typed dispatch sets it, where the panel resolves from the path-derived scope.
  const [detail, setDetail] = useState<OpenAdminBarDetail | undefined>(undefined)
  const [width, setWidth] = useState(RAIL_WIDTH)
  const [resizing, setResizing] = useState(false)
  const [hydrated, setHydrated] = useState(false)
  // Drives the desktop slide-in: the panel mounts translated off to the right, then settles to 0
  // on the next frame so opening reads as a slide from the side.
  const [shown, setShown] = useState(false)
  // The "Search settings" query, lifted OUT of the scrolling body into this panel shell (ADR-516 Phase E)
  // so the search input can live in the non-scrolling top bar while the body keeps rendering the results.
  const [query, setQuery] = useState('')

  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const bodyScrollRef = useRef<HTMLDivElement>(null)
  const requestedAppId = detail?.appId
  const requestedApp = useCallback(() => {
    if (!requestedAppId) return null
    return Array.from(bodyScrollRef.current?.querySelectorAll<HTMLElement>('[data-admin-app]') ?? []).find((node) => node.dataset.adminApp === requestedAppId) ?? null
  }, [requestedAppId])

  const pathname = usePathname()
  const isDesktop = useIsDesktop()
  const model = useSettingsPanel(detail)

  // CLOSING THE EDIT PANEL WITH WORK NOBODY ELSE CAN SEE.
  // The owner's report: layout edits sat unpublished and read as a rendering bug, and closing this
  // panel gave no signal at all. `beforeunload` covers leaving the PAGE; this covers leaving the
  // EDITOR, which is the more common way to lose track of a draft.
  //
  // The flag comes from lib/layout/unpublished-work.ts rather than a store, because the publish bar
  // that knows about autosave + draft lives in the page body, in a different React tree from this
  // shell component (see that file for why lifting a provider would be backwards).
  //
  // It asks in the house dialog (lib/ui/ask.ts), which holds the close until it is answered.
  // The close control's LOOK, not its behaviour. hasUnpublishedWork() is a module variable read at click
  // time, which is right for the guard but cannot repaint anything; this subscription is what the flag's
  // `subscribeUnpublishedWork` export was written for and had no consumer for. Without it the operator's
  // only signal was a confirm() that fired AFTER they had already committed to closing.
  const [unpublished, setUnpublished] = useState(false)
  useEffect(() => subscribeUnpublishedWork(setUnpublished), [])

  const closeGuarded = useCallback(async () => {
    if (hasUnpublishedWork() && !(await askConfirm(UNPUBLISHED_WARNING))) return
    setOpen(false)
  }, [setOpen])

  const { hasContent } = model
  // Resets the drill screen + query on route/scope change (the desktop bar persists across nav).
  const resetKey = `${pathname}::${detail?.scope?.kind ?? ''}`

  // Clear the search when the scope/route changes — the body remounts on `resetKey`, so the lifted query
  // must reset alongside it (it previously lived inside the remounted body).
  useEffect(() => {
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    setQuery('')
  }, [resetKey])

  // ── The trigger seam (docs/ADMIN-RAIL.md): the typed `open-admin-bar` event stores the dispatch's
  //   { scope, caps } and OPENS (never toggles), so a deep-link from an "Edit" button always lands open,
  //   pointed at that scope. ──
  useEffect(() => {
    function onTyped(e: Event) {
      const d = (e as CustomEvent<OpenAdminBarDetail>).detail
      setDetail(d)
      setOpen(true)
      setQuery('')
      // Remember this scoped open so a refresh can rebuild the rail (bug 1 + bug 3). Keyed by the path it
      // was opened on, so restore only fires when the same page reloads. Read the LIVE path (the []-scoped
      // listener's closure has none).
      try {
        sessionStorage.setItem(STORAGE_DETAIL, JSON.stringify({ path: window.location.pathname, detail: d }))
      } catch {
        /* storage full / unavailable — the bar still works, it just will not restore on refresh */
      }
    }
    window.addEventListener(OPEN_ADMIN_BAR, onTyped)
    return () => window.removeEventListener(OPEN_ADMIN_BAR, onTyped)
  }, [])

  // Close on Escape while open (both surfaces). GUARDED: Escape is the standard slide-over
  // dismissal and was the single most likely way to lose track of an unpublished draft, since it
  // takes no aim and leaves no trace. It bypassed closeGuarded entirely until an adversarial pass
  // caught it.
  //
  // Depends on `closeGuarded` DIRECTLY, not through a ref. The first version mirrored the callback
  // into a ref and assigned `ref.current` in the render body to keep the deps at [open] — which is
  // the "Cannot access refs during render" violation (react-hooks/refs), and it fails CI. No ref is
  // needed: closeGuarded is a useCallback over [setOpen], and a useState setter is referentially
  // stable for the life of the component, so this listener still binds exactly once per open.
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') closeGuarded()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, closeGuarded])

  // ── Mobile-only: close when the route changes (navigating away closes the sheet — mobile
  // expectation). The desktop slide-over deliberately persists across navigation. ──
  // Compared with the last run rather than fired on every run: the first click mounts this bar and opens
  // it at once, and a mount effect that runs again (React's development double run) would shut it.
  const closedFor = useRef({ pathname, isDesktop })
  useEffect(() => {
    const last = closedFor.current
    closedFor.current = { pathname, isDesktop }
    if (isDesktop || (last.pathname === pathname && last.isDesktop === isDesktop)) return
    setOpen(false)
  }, [pathname, isDesktop])

  // ── Desktop-only: hydrate persisted open + width once (guarded to the desktop branch, as the
  // localStorage state belongs to the slide-over; the mobile sheet always starts closed). ──
  useEffect(() => {
    if (!isDesktop || hydrated) return
    const savedOpen = localStorage.getItem(STORAGE_OPEN) === '1'
    const savedWidth = Number(localStorage.getItem(STORAGE_WIDTH))
    /* eslint-disable react-hooks/set-state-in-effect */
    if (savedOpen) setOpen(true)
    if (Number.isFinite(savedWidth) && savedWidth > 0) setWidth(clampWidth(savedWidth))
    // Restore the scoped detail if the bar was open on THIS same page — rebuilds a Space rail's scope so it
    // repopulates on refresh instead of coming back empty (bug 1 + bug 3). Path-guarded so a stored detail
    // from another route never bleeds in.
    if (savedOpen) {
      try {
        const raw = sessionStorage.getItem(STORAGE_DETAIL)
        if (raw) {
          const parsed = JSON.parse(raw) as { path?: string; detail?: OpenAdminBarDetail }
          if (parsed?.path === window.location.pathname && parsed.detail) setDetail(parsed.detail)
        }
      } catch {
        /* malformed / unavailable — fall back to the path-derived scope, as before */
      }
    }
    setHydrated(true)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [isDesktop, hydrated])

  // ── Desktop-only: persist + report state up once hydrated. ──
  useEffect(() => {
    if (!hydrated) return
    localStorage.setItem(STORAGE_OPEN, open ? '1' : '0')
    localStorage.setItem(STORAGE_WIDTH, String(width))
    // Report the EFFECTIVE open to the shell — `open && hasContent`. The panel renders nothing when there is
    // no content (e.g. a Space rail before its scope is restored), so reporting bare `open` would size the
    // content column down for a rail that is not there (bug 1: "rail gone but content squished"). Gating on
    // hasContent keeps the squeeze in lock-step with what actually renders.
    onStateChange?.({ open: open && hasContent, width, resizing })
  }, [open, width, resizing, hydrated, hasContent, onStateChange])

  // Start at the top on a plain open or scope change. An explicit authorized app
  // entry has already scrolled its node into view and must retain that position.
  useEffect(() => {
    if (open && !requestedApp()) bodyScrollRef.current?.scrollTo?.({ top: 0 })
  }, [open, resetKey, requestedApp])

  // Desktop slide-in choreography: show on open (next frame), reset on close.
  useEffect(() => {
    if (!open) {
      /* eslint-disable-next-line react-hooks/set-state-in-effect */
      setShown(false)
      return
    }
    const id = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(id)
  }, [open])

  // Desktop-only: move focus into the panel on open (the close button); restore to body on close.
  useEffect(() => {
    if (!isDesktop || !hydrated) return
    if (open) {
      // The body already focused an authorized typed app entry. Do not move
      // focus straight back to Close after the child effect has selected Page.
      const target = requestedApp()
      if (target) target.focus({ preventScroll: true })
      else closeButtonRef.current?.focus()
    } else {
      document.body?.focus?.()
    }
  }, [open, hydrated, isDesktop, requestedApp])

  // Phone sheet: the same first focus as the desktop bar (Close, unless the body already focused a
  // requested app entry), then the kit trap keeps Tab inside the sheet and returns focus to the
  // trigger on close (SCAN-1225 follow-up). Close is focused HERE, before the trap's own effect, so
  // the trap finds focus already inside and leaves it: its default is the first focusable, which is
  // the backdrop button, and the next is the search field, which would raise the keyboard on a phone.
  const sheetOpen = open && hasContent && !isDesktop
  useEffect(() => {
    if (!sheetOpen) return
    if (!sheetRef.current?.contains(document.activeElement)) closeButtonRef.current?.focus()
  }, [sheetOpen])
  useDialogFocusTrap(sheetOpen, sheetRef)

  // ── Resize handle (pointer): drag the LEFT edge. Dragging LEFT widens. ──
  const onHandlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault()
      const startX = e.clientX
      const startW = width
      setResizing(true)
      const onMove = (ev: PointerEvent) => setWidth(clampWidth(startW + (startX - ev.clientX)))
      const onUp = () => {
        setResizing(false)
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    },
    [width],
  )

  // ── Resize handle (keyboard): Left/Right step the width; Home/End jump to the bounds. ──
  const onHandleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      setWidth((w) => clampWidth(w + WIDTH_STEP))
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      setWidth((w) => clampWidth(w - WIDTH_STEP))
    } else if (e.key === 'Home') {
      e.preventDefault()
      setWidth(MIN_WIDTH)
    } else if (e.key === 'End') {
      e.preventDefault()
      setWidth(MAX_WIDTH)
    }
  }, [])

  useEffect(() => { onListening?.() }, [onListening])

  // Nothing to manage here, or closed: render nothing — the rail shows normally underneath.
  if (!hasContent) return null
  if (!open) return null

  // ── DESKTOP (lg+): the resizable slide-over over the right-rail column. ──
  if (isDesktop) {
    return (
      <aside
        role="dialog"
        aria-label="Page settings"
        style={{
          width: width + RIGHT_BUFFER,
          right: -RIGHT_BUFFER,
          transform: shown ? 'translateX(0)' : 'translateX(100%)',
        }}
        className={`absolute inset-y-0 z-50 hidden flex-col border-l border-border bg-surface shadow-pop lg:flex ${
          resizing ? '' : 'transition-transform duration-200 ease-out motion-reduce:transition-none'
        }`}
      >
        {/* Grab handle — the LEFT edge resize affordance. */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize settings"
          aria-valuemin={MIN_WIDTH}
          aria-valuemax={MAX_WIDTH}
          aria-valuenow={width}
          tabIndex={0}
          onPointerDown={onHandlePointerDown}
          onKeyDown={onHandleKeyDown}
          className="group absolute inset-y-0 left-0 z-10 flex w-3 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center focus:outline-none"
        >
          <span className="h-10 w-1 rounded-pill bg-border-strong transition-colors group-hover:bg-primary group-focus-visible:bg-primary motion-reduce:transition-none" />
        </div>

        {/* The panel cover is full column height, but its CONTENT sticks to the viewport. */}
        <div className="sticky top-[var(--app-header-h)] flex max-h-[calc(100dvh-var(--app-header-h))] flex-col">
          {/* The fixed top bar (search + close) sits ABOVE the scroll region, so nothing can render above
              the search on scroll — the search bar IS the top of the rail (ADR-516 Phase E). */}
          <AdminBarTopBar
            query={query}
            onQueryChange={setQuery}
            onClose={closeGuarded}
            unpublished={unpublished}
            closeRef={closeButtonRef}
          />

          {/* Body — the ONLY scroll region, below the top bar. */}
          <div ref={bodyScrollRef} className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-5">
            <AdminBarBody key={`${resetKey}:${detail?.appId ?? ''}`} model={model} query={query} onQueryChange={setQuery} focusAppId={detail?.appId} />
          </div>
        </div>
      </aside>
    )
  }

  // ── MOBILE (< lg): the full-screen sheet, PORTALED to <body> so it escapes the
  // `hidden lg:flex` rail column this component mounts inside and covers the viewport. ──
  if (typeof document === 'undefined') return null
  const sheet = (
    <div ref={sheetRef} className="fixed inset-0 z-[70] lg:hidden" role="dialog" aria-modal="true" aria-label="Page settings">
      {/* Backdrop — tap to dismiss. */}
      <button
        type="button"
        aria-label="Close settings"
        // GUARDED. This backdrop is a second, full-screen "Close settings" control and is the
        // PRIMARY dismissal gesture on a phone. It uses onClick rather than the onClose prop, which
        // is why the first drift guard (matching `onClose=`) missed it while reporting the surface
        // as fully covered.
        onClick={closeGuarded}
        className="absolute inset-0 bg-ink/40"
      />
      {/* Sheet — full-width on a phone (w-full), a right-side sheet on a tablet (max-w-md). */}
      <div className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-border bg-surface shadow-pop">
        {/* The fixed top bar (search + close) sits ABOVE the scroll region, so nothing can render above the
            search on scroll — the search is the top of the sheet (ADR-516 Phase E). */}
        <AdminBarTopBar query={query} onQueryChange={setQuery} onClose={closeGuarded} unpublished={unpublished} closeRef={closeButtonRef} />
        <div ref={bodyScrollRef} className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-5">
          <AdminBarBody key={`${resetKey}:${detail?.appId ?? ''}`} model={model} query={query} onQueryChange={setQuery} focusAppId={detail?.appId} />
        </div>
      </div>
    </div>
  )
  return createPortal(sheet, document.body)
}
