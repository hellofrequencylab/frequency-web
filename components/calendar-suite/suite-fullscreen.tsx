'use client'

import { createContext, useCallback, useContext, useMemo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Maximize2, X } from 'lucide-react'
import { IconButton } from '@/components/ui/icon-button'

// THE TOGGLE LIVES IN THE CALENDAR'S OWN HEADER (owner 2026-11-30: "Remove breadcrumb / fullscreen button
// head area. Make sure the controls are displayed but fill that space with Calendar"). The wrapper no
// longer draws a bar of its own above the suite; it hands the toggle to the suite header through this
// context, so the button sits beside Settings and the calendar takes the strip it used to fill.
type FullscreenCtx = { full: boolean; toggle: () => void; attachButton: (node: HTMLButtonElement | null) => void }
const SuiteFullscreenContext = createContext<FullscreenCtx | null>(null)

/** The Fullscreen / Exit fullscreen button, drawn by the suite header when a SuiteFullscreen wraps it. */
export function SuiteFullscreenToggle() {
  const ctx = useContext(SuiteFullscreenContext)
  if (!ctx) return null
  const { full, toggle, attachButton } = ctx
  return (
    <IconButton
      ref={attachButton}
      label={full ? 'Exit fullscreen' : 'Fullscreen'}
      variant="bordered"
      onClick={toggle}
      aria-pressed={full}
      data-suite-fullscreen-toggle
    >
      {full ? <X className="h-4 w-4" aria-hidden /> : <Maximize2 className="h-4 w-4" aria-hidden />}
    </IconButton>
  )
}

// FULLSCREEN (owner 2026-11-29: "Fullscreen Popup (admin view on space page) - Display the same view as
// the fullscreen", "Console Calendar view - Max viewing / edits", "Make sure there is a way to exit
// fullscreen").
//
// One wrapper around the ONE team calendar suite, used by the console and by the Admin view of the
// Space's Calendar tab. Fullscreen lifts the very same suite (same state, same selection, same edits)
// into a layer over the whole window, site header and footer included; it never mounts a second calendar.
//
// How it stays the same calendar: the suite renders through a portal into one host element this wrapper
// owns. Going fullscreen MOVES that host to <body> (and back), so React keeps every bit of the suite's
// state, while the layer escapes whatever stacking context the page put it in. The month scroll is kept
// across the move. The layer sits at z-[75]: above the page chrome and the mobile sheets (z-[70]), below
// the shared Dialog (z-[80]), so a save or delete dialog opened from the suite still shows on top.
//
// The suite mounts once the calendar's stylesheet is applied (the probe below reads `--cal-h` off a
// `.cal-suite`), so the month grid measures its real height and opens on the month it was asked to,
// never on the first month of the scroll window. A clear "Exit fullscreen" button and Escape bring it
// back, unless something inside the suite (a sheet, the command bar) already took that Escape.

/** Where a month block's top sits inside a scroller, in the scroller's own scroll coordinates. */
function blockTop(scroller: HTMLElement, block: HTMLElement): number {
  return block.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
}

/** The month block the reader is on (the one the title follows: its top is less than 60px below the
 *  scroller's top) and how far into it they are, as a share of its height. A sliver of the month before
 *  it counts as being at the block's top. */
function blockAnchor(scroller: HTMLElement): { ym: string; into: number } | null {
  const blocks = Array.from(scroller.querySelectorAll<HTMLElement>('.cal-mblock[data-ym]'))
  for (const block of blocks) {
    const top = blockTop(scroller, block)
    const h = block.offsetHeight
    if (h > 0 && top + h > scroller.scrollTop + 60) {
      return { ym: block.dataset.ym ?? '', into: Math.max(0, (scroller.scrollTop - top) / h) }
    }
  }
  return null
}

const LAYER = 'fixed inset-0 z-[75] flex flex-col gap-3 overflow-auto bg-canvas p-3 sm:p-4'

export function SuiteFullscreen({
  toolbar = null,
  label,
  children,
}: {
  /** Controls drawn on the left of the bar above the calendar (the Space tab's Admin / Public switch). */
  toolbar?: ReactNode
  /** What the fullscreen layer is called to a screen reader, e.g. "Royal Temple calendar". */
  label: string
  children: ReactNode
}) {
  const [full, setFull] = useState(false)
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [styled, setStyled] = useState(false)
  const slot = useRef<HTMLDivElement | null>(null)
  const probe = useRef<HTMLDivElement | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)

  // The host the suite renders into, created on the client and parked in the page's slot.
  const attachSlot = useCallback((node: HTMLDivElement | null) => {
    slot.current = node
    if (!node) return
    setHost((current) => {
      if (current) return current
      const el = document.createElement('div')
      el.dataset.suiteFullscreenHost = ''
      el.style.display = 'contents'
      node.appendChild(el)
      return el
    })
  }, [])
  useEffect(() => () => host?.remove(), [host])

  // Wait for the calendar's stylesheet before drawing the suite.
  useEffect(() => {
    if (styled) return
    let frame = 0
    let tries = 0
    const check = () => {
      const node = probe.current
      const ready = node ? getComputedStyle(node).getPropertyValue('--cal-h').trim() !== '' : false
      // Never hold the calendar back for more than about two seconds.
      if (ready || ++tries > 120) setStyled(true)
      else frame = requestAnimationFrame(check)
    }
    check()
    return () => cancelAnimationFrame(frame)
  }, [styled])

  // Move the host between the page and <body>, keeping every scroll position inside it.
  useLayoutEffect(() => {
    if (!host || !slot.current) return
    const target = full ? document.body : slot.current
    if (host.parentElement === target) return
    const scrollers = Array.from(host.querySelectorAll<HTMLElement>('.cal-scroll, [data-suite-scroll]'))
    // A raw pixel offset lands somewhere else once the layer is wider or narrower, because every month
    // block changes height. So each scroller is kept as "this month block, this far into it", scaled to
    // the block's new height. Without that the month opened in fullscreen with a slice of the month
    // before it showing above the band (owner screenshot 2026-11-30).
    const kept = scrollers.map((el) => ({ top: el.scrollTop, left: el.scrollLeft, anchor: blockAnchor(el) }))
    target.appendChild(host)
    scrollers.forEach((el, i) => {
      const k = kept[i]
      const block = k.anchor ? el.querySelector<HTMLElement>(`.cal-mblock[data-ym="${k.anchor.ym}"]`) : null
      el.scrollTop = block && k.anchor ? Math.round(blockTop(el, block) + k.anchor.into * block.offsetHeight) : k.top
      el.scrollLeft = k.left
    })
  }, [full, host])

  useEffect(() => {
    if (!full) return
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      setFull(false)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey)
    }
  }, [full])

  // Focus follows the button across the swap, so a keyboard user is never dropped at the top of the page.
  // Not on first paint: opening the page must not move focus.
  const swapped = useRef(false)
  useEffect(() => {
    if (!swapped.current) {
      swapped.current = true
      return
    }
    buttonRef.current?.focus({ preventScroll: true })
  }, [full])

  const toggle = useCallback(() => setFull((f) => !f), [])
  const attachButton = useCallback((node: HTMLButtonElement | null) => {
    buttonRef.current = node
  }, [])
  const ctxValue = useMemo(() => ({ full, toggle, attachButton }), [full, toggle, attachButton])

  const layer = (
    <div
      data-suite-fullscreen={full ? 'on' : 'off'}
      role={full ? 'dialog' : undefined}
      aria-modal={full ? true : undefined}
      aria-label={full ? label : undefined}
      className={full ? LAYER : 'space-y-3'}
    >
      {toolbar ? (
        <div data-suite-fullscreen-bar className="flex min-w-0 flex-wrap items-center gap-2">
          {toolbar}
        </div>
      ) : null}
      <SuiteFullscreenContext.Provider value={ctxValue}>
        <div className="min-w-0 flex-1">{children}</div>
      </SuiteFullscreenContext.Provider>
    </div>
  )

  return (
    <div ref={attachSlot} data-suite-fullscreen-slot>
      <div ref={probe} className="cal-suite" aria-hidden style={{ display: 'none' }} />
      {host && styled ? createPortal(layer, host) : <div style={{ minHeight: 560 }} aria-busy="true" />}
    </div>
  )
}
