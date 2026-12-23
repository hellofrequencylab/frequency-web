'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useDialogFocusTrap } from '@/components/ui/use-dialog-focus-trap'
import { usePortaledSpaceTheme } from '@/components/ui/use-portaled-space-theme'
import { useIsClient } from '@/components/ui/use-is-client'
// Under Frequency (ADR-1737) the window is the members kit's frosted sheet (`mu-window`,
// app/themes/frequency/members-ui.css) and its kicker the kit's `.k`. Inlined at build.
import { SITE_DESIGN } from '@/lib/theme/design'

// The Studio — the one familiar "creation window" reused across the site. Anywhere
// there's something to make (a journey today; circles, practices, events next), the
// same shell launches: an overlay panel (full-screen on mobile) with a top chrome
// bar, a scrollable body the entity fills with its tools, and a sticky footer action
// bar. Entity-specific content + footer are passed in; the chrome, focus-trap-lite,
// Esc-to-close, scroll-lock, and feel are shared. See docs ADR-142.
//
// Reuse for a new entity: render <StudioWindow eyebrow="Studio · Circle" footer={…}>
// with that entity's tool components as children — no new chrome.

export function StudioWindow({
  open,
  onClose,
  eyebrow,
  children,
  footer,
  closeLabel = 'Close',
  hideChrome = false,
  dismissOnBackdrop = true,
  ariaLabel,
}: {
  open: boolean
  onClose: () => void
  /** Small kicker top-left, e.g. "Studio · Journey". */
  eyebrow?: ReactNode
  children: ReactNode
  /** Sticky bottom action bar (save state · primary actions). */
  footer?: ReactNode
  closeLabel?: string
  /** Hide the top chrome bar (eyebrow + close X) entirely. Used when the entity owns its own header
   *  (e.g. the Event window's logo bar carries the close button), so there is no separate top line. */
  hideChrome?: boolean
  /**
   * Whether a click on the backdrop dismisses the window. Defaults to true (every window that
   * existed before this prop). Pass `false` where the window holds work a stray tap must not throw
   * away — the Spark modal (ADR-1017) does, because a mis-tap on the dim area beside a half-answered
   * wizard is the cheapest possible gesture and the most expensive possible outcome.
   */
  dismissOnBackdrop?: boolean
  /** Accessible name for the dialog. Give one whenever the eyebrow is not the whole story. */
  ariaLabel?: string
}) {
  // Trap + restore focus while open (the "focus-trap-lite" the header promised but never
  // implemented). Esc + scroll-lock stay in the effect below; the hook adds only focus.
  const panelRef = useRef<HTMLDivElement>(null)
  const isClient = useIsClient()
  useDialogFocusTrap(open && isClient, panelRef)
  // Left in place so the window can carry the opener's Space theme across the portal.
  const anchorRef = useRef<HTMLSpanElement>(null)
  const applySpaceTheme = usePortaledSpaceTheme(anchorRef)

  // Esc to close + lock the page scroll behind the window while open.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open || !isClient) return <span ref={anchorRef} hidden aria-hidden="true" />

  // Portaled to the body, like Dialog: a fixed box anchors to the nearest animated or filtered
  // ancestor, and the page column is one, so in place the window sat inside that column with its
  // title under the site header (LIVE-4700).
  return (
    <>
    <span ref={anchorRef} hidden aria-hidden="true" />
    {createPortal(
    <div
      ref={applySpaceTheme}
      className="fixed inset-0 z-[80] flex items-stretch justify-center bg-ink/50 backdrop-blur-sm sm:items-center sm:p-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
      onMouseDown={(e) => {
        if (dismissOnBackdrop && e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      {/* Desktop: size to the content (a quick "name it" create step stays a compact card),
          capped at 86vh so a full builder scrolls instead of overflowing. */}
      <div
        ref={panelRef}
        tabIndex={-1}
        className={
          SITE_DESIGN === 'frequency'
            ? 'mu-window flex h-full w-full flex-col overflow-hidden outline-none sm:h-auto sm:max-h-[86vh] sm:max-w-3xl'
            : 'flex h-full w-full flex-col overflow-hidden bg-canvas lift-3 outline-none sm:h-auto sm:max-h-[86vh] sm:max-w-3xl sm:rounded-card sm:border sm:border-border'
        }
      >
        {/* Chrome bar — skipped when the entity owns its own header (hideChrome). Esc still closes. */}
        {!hideChrome && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
            <p className={SITE_DESIGN === 'frequency' ? 'k' : 'eyebrow text-primary-strong'}>{eyebrow}</p>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="rounded-pill p-1.5 text-subtle transition-colors hover:bg-surface-elevated hover:text-text"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Body — the entity's tools */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">{children}</div>

        {/* Sticky footer action bar */}
        {footer && (
          <div className="shrink-0 border-t border-border bg-surface/80 px-4 py-3 backdrop-blur">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
    )}
    </>
  )
}
