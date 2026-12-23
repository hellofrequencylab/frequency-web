'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/field'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { clockLabel, dayLabel } from '@/lib/calendar/planner/days'
import type { QuickKind } from '@/lib/calendar/planner/pencil-it-in'

// QUICK ADD (README 1.4): a small card where you clicked, with a title, the four things you can add,
// and a door to the full Pencil it in sheet. Enter adds, Esc closes. It sits inside the calendar's own
// box and is placed from the click, kept on screen; on a narrow console it is a sheet at the bottom.

// Four things to add (SCAN-1454, LIVE-4614). A team meeting carries an agenda and notes for the team.
// Busy is time that is taken: a block the team reads, or the whole
// day closed. The saved kinds stay private and unavailable; the person only reads Busy.
type AddKind = 'pencil' | 'meeting' | 'busy' | 'todo'
const KINDS: { value: AddKind; label: string }[] = [
  { value: 'pencil', label: 'Pencil' },
  { value: 'meeting', label: 'Team meeting' },
  { value: 'busy', label: 'Busy' },
  { value: 'todo', label: 'To-do' },
]
const CARD_W = 340
const CARD_H = 340

export function SuiteQuick({
  day: firstDay,
  startMin: clickedMin,
  x,
  y,
  box,
  onAdd,
  onMore,
  onClose,
}: {
  day: string
  startMin: number | null
  /** The click, relative to the calendar's box. */
  x: number
  y: number
  /** The calendar box's size, to keep the card inside it. */
  box: { width: number; height: number }
  /** Returns a sentence when it failed, or null when it went through. */
  onAdd: (input: { kind: QuickKind; title: string; day: string; startMin: number | null; onlyMe?: boolean }) => Promise<string | null>
  /** Opens the full sheet on the chosen day. The typed title comes along. */
  onMore: (title: string, day: string) => void
  onClose: () => void
}) {
  const [title, setTitle] = useState('')
  // The day can be changed in the card, so the Add button needs no day picked first (SCAN-1455).
  const [day, setDay] = useState(firstDay)
  const [kind, setKind] = useState<AddKind>('pencil')
  // Busy for the whole day: nothing else can be planned on it.
  const [wholeDay, setWholeDay] = useState(false)
  // "Only me" (LIVE-2560): a Busy block nobody else reads. The team sees a Busy block.
  const [onlyMe, setOnlyMe] = useState(false)
  // A meeting is made for a time, and a click on a month day carries none, so the card asks for it.
  const [meetingAt, setMeetingAt] = useState(clickedMin === null ? '' : `${String(Math.floor(clickedMin / 60)).padStart(2, '0')}:${String(clickedMin % 60).padStart(2, '0')}`)
  const startMin = kind !== 'meeting' ? clickedMin : meetingAt ? Number(meetingAt.slice(0, 2)) * 60 + Number(meetingAt.slice(3, 5)) : null
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
  }, [])

  const left = Math.max(8, Math.min(x, box.width - CARD_W - 8))
  const top = Math.max(8, Math.min(y, box.height - CARD_H - 8))
  const when = `${dayLabel(day)}${startMin != null ? `, ${clockLabel(startMin)}` : ''}`

  const add = async () => {
    if (!title.trim() || busy) return
    setBusy(true)
    setError('')
    const saved: QuickKind = kind === 'busy' ? (wholeDay ? 'unavailable' : 'private') : kind
    const failed = await onAdd({ kind: saved, title: title.trim(), day, startMin, ...(saved === 'private' && onlyMe ? { onlyMe: true } : {}) })
    setBusy(false)
    if (failed) setError(failed)
  }

  return (
    <div className="cal-quick-wrap" data-cal-quick>
      <div className="cal-quick-scrim" onClick={onClose} aria-hidden />
      <form
        className="cal-quick fq-panel"
        role="dialog"
        aria-label="Quick add"
        style={{ '--qx': `${left}px`, '--qy': `${top}px` } as CSSProperties}
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
        }}
      >
        <Input ref={input} value={title} maxLength={200} placeholder="What is it?" aria-label="What is it?" onChange={(e) => setTitle(e.target.value)} />
        <SegmentedControl label="Kind" size="sm" value={kind} onChange={setKind} segments={KINDS} />
        {kind === 'busy' ? (
          <>
            <Checkbox label="The whole day" hint="Nothing else can be planned on it." checked={wholeDay} onChange={(e) => setWholeDay(e.target.checked)} />
            {wholeDay ? null : (
              <Checkbox label="Only me" hint="Your team sees Busy, nothing else." checked={onlyMe} onChange={(e) => setOnlyMe(e.target.checked)} />
            )}
          </>
        ) : null}
        <p className="cal-serif">{when}</p>
        <Input type="date" value={day} aria-label="Day" onChange={(e) => e.target.value && setDay(e.target.value)} />
        {kind === 'meeting' ? (
          <>
            <Input type="time" value={meetingAt} aria-label="Start time" onChange={(e) => setMeetingAt(e.target.value)} />
            <p className="text-meta text-muted">Only your team sees it. Open it to add an agenda and notes.</p>
          </>
        ) : null}
        {error ? (
          <p className="cal-form-err" role="alert">
            {error}
          </p>
        ) : null}
        <div className="cal-quick-foot">
          <button type="button" className="cal-plink" onClick={() => onMore(title.trim(), day)}>
            More dates and a template
          </button>
          <Button type="submit" size="sm" disabled={!title.trim()} loading={busy}>
            Add
          </Button>
        </div>
      </form>
    </div>
  )
}
