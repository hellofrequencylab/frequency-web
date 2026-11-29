'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { Plus, Check, X, ArrowLeftRight } from 'lucide-react'
import { adoptPracticeAction, swapPracticeAction, dropPracticeAction } from '@/app/(main)/practices/actions'
import { isError } from '@/lib/action-result'
import { Button, buttonGeometry } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { choiceTileClasses } from '@/components/ui/choice-tile'
import { cn } from '@/lib/utils'
import { keepInTouchQuestion } from '@/lib/crm/keep-in-touch-copy'
import { Checkbox } from '@/components/ui/checkbox'
import { TERM_PRESETS, ACTIVE_PRACTICE_CAP } from '@/lib/practices/adoption'

// Toggle a practice in/out of your personal practices — with the COMMITMENT picker (ADR-920).
// Tapping Adopt opens a small panel: four term chips (2 / 4 / 8 weeks / Ongoing; 4 is the
// default focus, 8 carries the "makes it stick" hint) and an optional "When will you do it?"
// field. Tapping a chip adopts immediately with that term — the fast yes stays one tap after
// open. Adopted reads as ORANGE (the primary fill); clicking it removes. `fullWidth` is the
// card-footer variant.
//
// The panel is position:FIXED and anchored to the button's rect at open, because the cards
// this button lives in (EntityCard) are overflow-hidden — an absolute popover would clip.
// Fixed positioning escapes every ancestor clip; the position is computed once on open
// (scroll/resize close the panel rather than tracking it). Focus moves to the default chip
// on open and back to the button on close; Escape and click-outside close.
export function AdoptPracticeButton({
  practiceId,
  adopted,
  fullWidth = false,
  keepInTouch = null,
}: {
  practiceId: string
  adopted: boolean
  fullWidth?: boolean
  /** LIVE-2570: the Space's name when adopting this Space's Practice should ask "Let this Space keep
   *  in touch?". Absent = no question. Starts unticked: a yes is only ever the person's own. */
  keepInTouch?: string | null
}) {
  const [pending, start] = useTransition()
  const [panel, setPanel] = useState<{ top: number; left: number } | null>(null)
  const [cue, setCue] = useState('')
  const [stayInTouch, setStayInTouch] = useState(false)
  // The cap's swap prompt (ADR-920 Phase 4): set when adopting bounced at 5 active — the
  // member picks one to make room, or backs out. Carries the term they chose.
  const [swap, setSwap] = useState<{ held: { id: string; title: string }[]; termWeeks: number | null } | null>(null)
  const [swapError, setSwapError] = useState<string | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const defaultChipRef = useRef<HTMLButtonElement>(null)

  const PANEL_W = 256
  const PANEL_H = keepInTouch ? 262 : 230 // approximate; clamped against the viewport below

  const openPanel = () => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    // Prefer above the button; fall below when there is no room. Clamp horizontally.
    const top = rect.top >= PANEL_H + 12 ? rect.top - PANEL_H - 8 : Math.min(rect.bottom + 8, window.innerHeight - PANEL_H - 8)
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - PANEL_W - 8))
    setPanel({ top: Math.max(8, top), left })
  }

  useEffect(() => {
    if (!panel) return
    defaultChipRef.current?.focus()
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!panelRef.current?.contains(t) && !buttonRef.current?.contains(t)) setPanel(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPanel(null)
        buttonRef.current?.focus()
      }
    }
    const onScrollOrResize = () => setPanel(null)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScrollOrResize, true)
    window.addEventListener('resize', onScrollOrResize)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
    }
  }, [panel])

  // The adopt control's two states share the button GEOMETRY (shape, padding, tap floor); each
  // state supplies its own palette. `min-h-9` keeps the original height floor.
  const layout = `min-h-9 ${fullWidth ? 'w-full' : ''}`

  if (adopted) {
    return (
      <Button
        type="button"
        disabled={pending}
        title="Remove from your practices"
        onClick={() => start(async () => void (await dropPracticeAction(practiceId)))}
        className={layout}
      >
        {pending ? (
          <>
            <X className="h-4 w-4 shrink-0" /> Removing…
          </>
        ) : (
          <>
            <Check className="h-4 w-4 shrink-0" /> Adopted
          </>
        )}
      </Button>
    )
  }

  const adoptWith = (termWeeks: number | null) => {
    start(async () => {
      const res = await adoptPracticeAction(practiceId, {
        termWeeks,
        cue: cue.trim() || null,
        ...(keepInTouch && stayInTouch ? { keepInTouch: true } : {}),
      })
      if (!isError(res) && res.data.atCap && res.data.held) {
        // At the cap: keep the panel open, switch it to the swap prompt.
        setSwap({ held: res.data.held, termWeeks })
        return
      }
      setPanel(null)
      setSwap(null)
    })
  }

  const swapWith = (dropId: string) => {
    const chosen = swap
    setSwapError(null)
    start(async () => {
      const res = await swapPracticeAction(dropId, practiceId, {
        termWeeks: chosen?.termWeeks ?? null,
        cue: cue.trim() || null,
        ...(keepInTouch && stayInTouch ? { keepInTouch: true } : {}),
      })
      if (isError(res)) {
        // The server rolled a half-swap back; say so and keep the panel so the member can retry.
        setSwapError(res.error)
        return
      }
      setPanel(null)
      setSwap(null)
    })
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={pending}
        aria-expanded={!!panel}
        aria-haspopup="dialog"
        onClick={() => (panel ? setPanel(null) : openPanel())}
        className={buttonGeometry(
          'md',
          `${layout} border border-border bg-surface text-text hover:border-primary hover:text-primary-strong`,
        )}
      >
        <Plus className="h-4 w-4 shrink-0" /> {pending ? 'Adding…' : 'Adopt'}
      </button>

      {panel && swap && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Your practice list is full"
          style={{ position: 'fixed', top: panel.top, left: panel.left, width: PANEL_W }}
          className="z-50 rounded-card border border-border bg-surface-elevated p-3 lift-3"
        >
          <p className="flex items-center gap-1.5 text-meta font-semibold text-text">
            <ArrowLeftRight className="h-3.5 w-3.5 text-primary-strong" aria-hidden />
            You hold {ACTIVE_PRACTICE_CAP} already. Swap one out?
          </p>
          <p className="mt-1 text-2xs text-muted">
            A short list is the point: the ones you keep are the ones that happen. Pick one to
            set down. Its history stays yours.
          </p>
          <div className="mt-2 space-y-1">
            {swap.held.map((h) => (
              <button
                key={h.id}
                type="button"
                disabled={pending}
                onClick={() => swapWith(h.id)}
                className={choiceTileClasses(false, 'block w-full truncate rounded-control px-2 py-1.5 text-left text-meta font-medium text-text')}
              >
                {h.title}
              </button>
            ))}
          </div>
          {swapError && <p className="mt-2 text-2xs font-medium text-danger">{swapError}</p>}
          <button
            type="button"
            onClick={() => {
              setSwap(null)
              setSwapError(null)
              setPanel(null)
            }}
            className="mt-2 text-2xs text-muted transition-colors hover:text-text"
          >
            Never mind, keep my list as it is
          </button>
        </div>
      )}

      {panel && !swap && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="How long will you take it on for?"
          style={{ position: 'fixed', top: panel.top, left: panel.left, width: PANEL_W }}
          className="z-50 rounded-card border border-border bg-surface-elevated p-3 lift-3"
        >
          <p className="text-meta font-semibold text-text">How long will you take it on for?</p>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {TERM_PRESETS.map((p) => (
              <button
                key={p.label}
                ref={p.default ? defaultChipRef : undefined}
                type="button"
                title={p.hint}
                onClick={() => adoptWith(p.weeks)}
                className={choiceTileClasses(!!p.default, cn('rounded-control px-2 py-1.5 text-meta font-semibold', p.default ? 'text-text' : 'text-muted hover:text-text'))}
              >
                {p.label}
                {p.recommended && <span className="block text-2xs font-normal text-muted">makes it stick</span>}
                {p.default && <span className="block text-2xs font-normal text-muted">most pick this</span>}
              </button>
            ))}
          </div>
          <label className="mt-2.5 block">
            <span className="text-2xs text-muted">
              When will you do it? Optional. Tying it to something you already do makes it far more likely to happen.
            </span>
            <Input
              type="text"
              value={cue}
              maxLength={140}
              onChange={(e) => setCue(e.target.value)}
              placeholder="After my morning coffee"
              className="mt-1 text-meta"
            />
          </label>
          {keepInTouch ? (
            <Checkbox
              checked={stayInTouch}
              onChange={(e) => setStayInTouch(e.target.checked)}
              label={keepInTouchQuestion(keepInTouch)}
              wrapperClassName="mt-2.5"
            />
          ) : null}
        </div>
      )}
    </>
  )
}
