'use client'

// Journeys v2 — the structure editor (ADR-252, J4b). A clean, structure-first builder: phases
// with bite-sized lessons (and optional library practices), edit title/type/content inline,
// reorder, delete, and live-preview in the player. Renders loose top-level steps too (existing
// pre-v2 journeys have steps with no phase) so nothing is ever hidden — matching the player,
// which wraps loose steps in an implicit phase. Calls the author-gated edit actions.

import { capsLabel } from '@/components/ui/caps-label'
import { useState, useTransition, type DragEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2, ChevronUp, ChevronDown, ChevronRight, Layers, Search, Dumbbell, X, Check, Sparkles, Award, Zap, ExternalLink, RefreshCw, Anchor, GripVertical } from 'lucide-react'
import {
  addPhaseAction,
  addModuleAction,
  addLessonAction,
  addPracticeBlockAction,
  addExtraCreditAction,
  updateBlockAction,
  removeBlockAction,
  moveBlockAction,
  reorderBlocksAction,
  draftSlotCoachingAction,
  populateWeekAction,
  setBlockPracticeAction,
  mintPracticeForBlockAction,
  setLeafAnchorAction,
  setLeafWarmupMessageAction,
} from '@/app/(main)/journeys/[slug]/edit/actions'
import { isError, type ActionResult } from '@/lib/action-result'
import { builderSegments, childrenInOrder, laneOf, moveTo, planSiblingOrder, type Lane } from '@/lib/journeys/block-order'
import { WARMUP_MESSAGE_MAX } from '@/lib/on-air'
import { practiceMatchesSupports } from '@/lib/journeys/practice-support-picker'
import type { CheckConfig } from '@/lib/journeys/store'
import { PillarChip } from './pillar-chip'
import { Input, Textarea } from '@/components/ui/field'
import { Button, buttonClasses } from '@/components/ui/button'
import { chipClasses } from '@/components/ui/chip'

export interface EditorBlock {
  id: string
  parentId: string | null
  blockType: string
  title: string
  body: string
  sortOrder: number
  /** Knowledge-check config for `check` blocks (build item §11.1 #2), else null. */
  check: CheckConfig | null
  /** The slot's Pillar (practice blocks) — drives the pillar chip + Vera grounding. */
  domainId: string | null
  /** The library practice this slot adopts (practice_id), or null. When set, the slot reads as
   *  adopted: pillar badge + a link out to the library practice + a Replace control to swap it. */
  practiceId: string | null
  /** Vera's per-slot coaching line (practice blocks), from settings.coaching_prompt. */
  coachingPrompt: string | null
  /** Extra-credit block (ADR-300 Part 2): a bonus task that pays Zaps, not a Pillar practice. */
  extraCredit: boolean
  /** Bonus Zaps paid on completing an extra-credit block. */
  bonusZaps: number
  /** Anchor (Master Template): this practice is the daily through-line. Read from settings.anchor.
   *  Optional + read defensively so a loaded block that doesn't surface it yet just reads false. */
  anchor?: boolean
  /** The raw block settings, when the loader passes them through. Lets the Anchor flag be read
   *  defensively via `settings.anchor` (and the P5 warm-up override via `settings.warmup_message`)
   *  even when they aren't mapped explicitly. */
  settings?: { anchor?: boolean; warmup_message?: string } | null
}

/** Whether a block is the daily Anchor (Master Template). Reads the mapped `anchor` first, then
 *  falls back to the raw `settings.anchor` (the contract's defensive read), so it works whichever
 *  way the loader exposes it. */
const isAnchor = (b: EditorBlock): boolean =>
  b.anchor === true || (b.settings as { anchor?: boolean } | null)?.anchor === true

// The authoring inspector for a `check` block: question + options (tap the circle to mark the
// correct one) + explanation. Members get instant feedback + retries in the player. Local state;
// onSave persists the whole config (settings.check) via updateBlockAction.
function CheckEditor({ initial, disabled, onSave }: { initial: CheckConfig | null; disabled: boolean; onSave: (c: CheckConfig) => void }) {
  const [cfg, setCfg] = useState<CheckConfig>(() => initial ?? { question: '', options: ['', ''], answer: 0, explanation: '' })
  const commit = (next: CheckConfig) => { setCfg(next); onSave(next) }
  return (
    <div className="mt-2 space-y-2 rounded-lg border border-border bg-surface p-2.5">
      <p className={capsLabel('text-2xs font-semibold text-muted')}>Knowledge check</p>
      <Input value={cfg.question} disabled={disabled} onChange={(e) => setCfg({ ...cfg, question: e.target.value })} onBlur={() => onSave(cfg)} aria-label="Question" placeholder="Question" />
      <div className="space-y-1.5">
        {cfg.options.map((opt, i) => (
          <div key={i} className="flex items-start gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => commit({ ...cfg, answer: i })}
              aria-label="Mark as the correct answer"
              title="Correct answer"
              className={`mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-pill border text-2xs font-bold ${cfg.answer === i ? 'border-success text-success' : 'border-border text-muted hover:border-text'}`}
            >
              {cfg.answer === i ? <Check className="h-3.5 w-3.5" /> : String.fromCharCode(65 + i)}
            </button>
            <div className="min-w-0 grow space-y-1">
              <Input value={opt} disabled={disabled} onChange={(e) => { const o = [...cfg.options]; o[i] = e.target.value; setCfg({ ...cfg, options: o }) }} onBlur={() => onSave(cfg)} aria-label={`Option ${i + 1}`} placeholder={`Option ${i + 1}`} />
              {cfg.answer !== i && (
                <Input
                  value={cfg.reasons?.[i] ?? ''}
                  disabled={disabled}
                  onChange={(e) => { const r = cfg.options.map((_, j) => cfg.reasons?.[j] ?? null); r[i] = e.target.value; setCfg({ ...cfg, reasons: r }) }}
                  onBlur={() => onSave(cfg)}
                  aria-label={`Why option ${i + 1} is not it`}
                  placeholder="Why not this one (optional)"
                />
              )}
            </div>
            {cfg.options.length > 2 && (
              <button type="button" disabled={disabled} onClick={() => { const o = cfg.options.filter((_, j) => j !== i); const r = cfg.reasons?.filter((_, j) => j !== i); commit({ ...cfg, options: o, ...(r ? { reasons: r } : {}), answer: Math.min(cfg.answer, o.length - 1) }) }} aria-label="Remove option" className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-subtle hover:text-danger">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>
      {cfg.options.length < 6 && (
        <button type="button" disabled={disabled} onClick={() => commit({ ...cfg, options: [...cfg.options, ''] })} className="inline-flex items-center gap-1 text-meta font-medium text-primary-strong hover:underline">
          <Plus className="h-3.5 w-3.5" /> Add option
        </button>
      )}
      <Input value={cfg.explanation ?? ''} disabled={disabled} onChange={(e) => setCfg({ ...cfg, explanation: e.target.value })} onBlur={() => onSave(cfg)} aria-label="Why this answer is right" placeholder="Why (shown after they answer)" />
      <p className="text-2xs text-muted">Tap the circle to mark the correct option. Members get instant feedback and can retry.</p>
    </div>
  )
}

export interface EditorPractice {
  id: string
  title: string
  description: string | null
  /** The practice's primary Pillar, retained for legacy callers and existing display. */
  pillarId: string | null
  /** All current authored supports. Omitted preserves primary-only callers. */
  supportIds?: string[]
}

/** The four Pillars (Mind/Body/Spirit/Expression), for the practice selector's facets. */
export interface EditorPillar {
  id: string
  name: string
  slug: string
}

const LEAF_TYPES = ['lesson', 'video', 'reading', 'exercise', 'reflection', 'check', 'resource'] as const
const LOOSE_KEY = '__loose__'

// One coaching slot for a practice block — Vera drafts a short line (grounded in the season,
// the Journey name, the practice, and its Pillar), and the author can edit it. Generated on
// demand to keep cost down; the action returns the text so the field updates without a refresh.
function SlotCoaching({
  slug,
  itemId,
  initialPrompt,
  initialWarmup,
  pillarName,
  disabled,
}: {
  slug: string
  itemId: string
  initialPrompt: string | null
  initialWarmup: string | null
  pillarName: string | null
  disabled: boolean
}) {
  const [questions, setQuestions] = useState<string[]>([])
  const [value, setValue] = useState(initialPrompt ?? '')
  const [warmup, setWarmup] = useState(initialWarmup ?? '')
  const [busy, startBusy] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const draft = () => {
    setError(null)
    startBusy(async () => {
      const res = await draftSlotCoachingAction(slug, itemId)
      if (isError(res)) setError(res.error ?? 'Vera could not draft a prompt.')
      else setQuestions(res.data.questions)
    })
  }
  return (
    <div className="mt-2 rounded-control border border-dashed border-primary/30 bg-primary-bg/20 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-primary-strong" />
          <span className={capsLabel('text-2xs font-semibold text-muted')}>Vera coaching prompt</span>
          {pillarName && (
            <span className="rounded-pill border border-border bg-surface px-1.5 py-0.5 text-2xs font-medium text-muted">{pillarName}</span>
          )}
        </div>
        <button
          type="button"
          disabled={disabled || busy}
          onClick={draft}
          className={buttonClasses('ghost', 'xs')}
        >
          <Sparkles className="h-3.5 w-3.5" /> {busy ? 'Thinking…' : 'Get writing questions'}
        </button>
      </div>
      {questions.length > 0 && <ul role="status" className="mt-2 text-body-sm text-muted">{questions.map(q => <li key={q}>{q}</li>)}</ul>}
      <Textarea
        value={value}
        disabled={disabled || busy}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => updateBlockAction(slug, itemId, { coachingPrompt: value })}
        rows={2}
        aria-label="Vera's coaching prompt for this step"
        placeholder="Write what participants should consider when they reach this practice."
        className="mt-1.5 resize-y"
      />
      {/* Per-step warm-up override (ADR-592, P5): shown in the timer pre-roll for this step, over
          the practice's own warm-up message. Blank = the practice's message (or a silent pre-roll). */}
      <p className={capsLabel('mt-2 block text-2xs font-semibold text-muted')}>Warm-up message for this step</p>
      <Textarea
        value={warmup}
        disabled={disabled}
        onChange={(e) => setWarmup(e.target.value)}
        onBlur={() => setLeafWarmupMessageAction(slug, itemId, warmup)}
        rows={2}
        maxLength={WARMUP_MESSAGE_MAX}
        aria-label="Warm-up message for this step"
        placeholder="Shown as the timer counts in, just for this Journey step. Leave blank to use the practice's own."
        className="mt-1 resize-y"
      />
      {error && <p className="mt-1 text-2xs text-danger">{error}</p>}
    </div>
  )
}

export function JourneyEditor({
  slug,
  planId = null,
  blocks,
  practices = [],
  pillars = [],
}: {
  slug: string
  /** The plan id — required for the Anchor toggle (setLeafAnchorAction takes a planId). The page
   *  passes it through; when absent the Anchor control just shows as read-only. */
  planId?: string | null
  blocks: EditorBlock[]
  practices?: EditorPractice[]
  pillars?: EditorPillar[]
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [picker, setPicker] = useState<string | null>(null) // phase id, or LOOSE_KEY
  // The practice block whose slot is being swapped (the "Replace" flow, J4b §9). Independent of
  // `picker` (the add-a-new-block flow) — both share the same pillar-faceted picker UI below.
  const [replacing, setReplacing] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  // Pillar facets for the practice selector: which Pillars are toggled on. Empty = all Pillars.
  // Unselected Pillars stay on screen (greyed), so the author sees the full set to choose from.
  const [pillarFilter, setPillarFilter] = useState<Set<string>>(new Set())
  const pillarNameById = new Map(pillars.map((p) => [p.id, p.name]))
  const pillarSlugById = new Map(pillars.map((p) => [p.id, p.slug]))
  const togglePillar = (id: string) =>
    setPillarFilter((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const [weekGuidance, setWeekGuidance] = useState<Record<string, string[]>>({})
  const coachWeek = (id: string) => start(async () => {
    const result = await populateWeekAction(slug, id)
    setWeekGuidance(previous => ({ ...previous, [id]: isError(result) ? [result.error] : result.data.questions }))
  })
  const run = (fn: () => Promise<unknown>) =>
    start(async () => {
      await fn()
      router.refresh()
    })

  // Tighter, phased builder: every step collapses to a one-line row (title + chip) and expands to
  // edit (body + coaching), and each phase folds away with a step count — so a full Journey reads as
  // a short outline, not an endless scroll of open textareas. A freshly added blank step auto-opens.
  const [openLeaves, setOpenLeaves] = useState<Set<string>>(new Set())
  // Empty phases (e.g. the wizard's not-yet-filled later weeks) start COLLAPSED; phases that already
  // have content (Week 1) start open — so after onboarding the editor reads as a tidy outline.
  const [closedPhases, setClosedPhases] = useState<Set<string>>(() => {
    const hasChild = new Set(blocks.filter((b) => b.parentId).map((b) => b.parentId as string))
    const closed = new Set<string>()
    for (const b of blocks) {
      if (b.blockType === 'phase' && b.parentId === null && !hasChild.has(b.id)) closed.add(b.id)
    }
    return closed
  })
  const toggleLeaf = (id: string) =>
    setOpenLeaves((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const togglePhase = (id: string) =>
    setClosedPhases((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const addAndOpen = (fn: () => Promise<ActionResult<{ id: string }>>) =>
    start(async () => {
      const res = await fn()
      if (!isError(res)) setOpenLeaves((prev) => new Set(prev).add(res.data.id))
      router.refresh()
    })

  // ── ONE ORDER, DRAWN AS STORED (LIVE-689) ────────────────────────────────────────────────────
  // sort_order orders every block kind among its siblings, and the member's player reads it that
  // way (lib/journeys/tree.ts). So the builder draws each parent's children in that same order,
  // practices, lessons and modules interleaved, and a drag or an arrow moves a block within its lane
  // (lib/journeys/block-order.ts). A drop shows the new order at once; the server's order replaces
  // it on the refresh (the override only applies to the `blocks` it was made from).
  const [drag, setDrag] = useState<{ lane: string; id: string } | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [localOrder, setLocalOrder] = useState<{ basis: EditorBlock[]; sort: Map<string, number> } | null>(null)
  const override = localOrder && localOrder.basis === blocks ? localOrder.sort : null
  const sorted = blocks
    .map((b) => (override?.has(b.id) ? { ...b, sortOrder: override.get(b.id) as number } : b))
    .sort((a, b) => a.sortOrder - b.sortOrder)
  // The current Anchor practice, if any — used to note "an anchor already exists" when turning a new
  // one on. Only one Anchor is expected; uniqueness isn't enforced in the UI (the orchestrator can).
  const anchorBlock = blocks.find((b) => b.blockType === 'practice' && isAnchor(b)) ?? null
  const toggleAnchor = (itemId: string, next: boolean) => {
    if (!planId) return
    run(() => setLeafAnchorAction(planId, itemId, next))
  }
  const isLeaf = (b: EditorBlock) => b.blockType !== 'phase' && b.blockType !== 'module'
  const phases = sorted.filter((b) => b.blockType === 'phase' && b.parentId === null)
  const lessonsOf = (phaseId: string) => sorted.filter((b) => b.parentId === phaseId && isLeaf(b))
  const modulesOf = (phaseId: string) => sorted.filter((b) => b.parentId === phaseId && b.blockType === 'module')

  /** A lane's ids in the order drawn: the exact list reorderBlocksAction checks against. */
  const laneIds = (parentId: string | null, lane: Lane) =>
    childrenInOrder(sorted, parentId)
      .filter((b) => laneOf(parentId, b.blockType) === lane)
      .map((b) => b.id)
  /** The drag key of a block's lane: its parent, or the top-level lane (phases / loose steps). */
  const laneKey = (b: EditorBlock) => b.parentId ?? laneOf(null, b.blockType)
  const dropOn = (b: EditorBlock) => {
    const d = drag
    setDrag(null)
    setDropTarget(null)
    if (!d || d.lane !== laneKey(b)) return
    const current = laneIds(b.parentId, laneOf(b.parentId, b.blockType))
    const next = moveTo(current, d.id, b.id)
    if (!next) return
    const slotOf = new Map(sorted.map((x) => [x.id, x.sortOrder]))
    const writes = planSiblingOrder(current.map((id) => ({ id, sort_order: slotOf.get(id) ?? 0 })), next) ?? []
    const sort = new Map(override ?? [])
    for (const w of writes) sort.set(w.id, w.to)
    setLocalOrder({ basis: blocks, sort })
    run(() => reorderBlocksAction(slug, b.parentId, next))
  }
  /** Drop-target props for a block's row: it accepts a drag only from its own lane. */
  const dropProps = (b: EditorBlock) => ({
    'data-drag-row': '',
    onDragOver: (e: DragEvent) => {
      if (!drag || drag.lane !== laneKey(b)) return
      e.preventDefault()
      e.stopPropagation()
      if (dropTarget !== b.id) setDropTarget(b.id)
    },
    onDrop: (e: DragEvent) => {
      if (!drag || drag.lane !== laneKey(b)) return
      e.preventDefault()
      e.stopPropagation()
      dropOn(b)
    },
  })
  const dropRing = (b: EditorBlock) => (drag && dropTarget === b.id && drag.id !== b.id ? ' ring-2 ring-primary' : '')
  /** The grip a pointer drags a row by. The arrows beside it are the keyboard path. */
  const dragHandle = (b: EditorBlock) => (
    <span
      draggable={!pending}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', b.id)
        const row = (e.currentTarget as HTMLElement).closest('[data-drag-row]')
        if (row) e.dataTransfer.setDragImage(row, 16, 16)
        setDrag({ lane: laneKey(b), id: b.id })
      }}
      onDragEnd={() => {
        setDrag(null)
        setDropTarget(null)
      }}
      aria-hidden
      title="Drag to reorder"
      className="flex h-9 w-6 shrink-0 cursor-grab items-center justify-center text-subtle hover:text-text active:cursor-grabbing"
    >
      <GripVertical className="h-4 w-4" />
    </span>
  )

  // A Module groups lessons into a session within a Phase (build item §11.1 #3). Own title +
  // its leaves + the same add-step tools. The player/tree already render Phase → Module → Lesson.
  const ModuleGroup = (m: EditorBlock) => (
    <div key={m.id} {...dropProps(m)} className={`mt-2 rounded-card border border-border bg-canvas p-3${dropRing(m)}`}>
      <div className="flex flex-wrap items-center gap-2">
        {dragHandle(m)}
        <span className={capsLabel('shrink-0 text-2xs font-semibold text-muted')}>Module</span>
        <Input
          defaultValue={m.title}
          onBlur={(e) => run(() => updateBlockAction(slug, m.id, { title: e.target.value }))}
          aria-label="Module title"
          placeholder="Module title"
          className="min-w-[8rem] flex-1 px-1.5 py-1.5 font-semibold"
        />
        <span className="ml-auto flex shrink-0 items-center gap-0.5">
          <button type="button" disabled={pending} onClick={() => run(() => moveBlockAction(slug, m.id, 'up'))} className="flex h-9 w-9 items-center justify-center rounded text-subtle hover:text-text" aria-label="Move up"><ChevronUp className="h-3.5 w-3.5" /></button>
          <button type="button" disabled={pending} onClick={() => run(() => moveBlockAction(slug, m.id, 'down'))} className="flex h-9 w-9 items-center justify-center rounded text-subtle hover:text-text" aria-label="Move down"><ChevronDown className="h-3.5 w-3.5" /></button>
          <button type="button" disabled={pending} onClick={() => run(() => removeBlockAction(slug, m.id))} className="flex h-9 w-9 items-center justify-center rounded text-subtle hover:text-danger" aria-label="Delete module"><Trash2 className="h-3.5 w-3.5" /></button>
        </span>
      </div>
      {renderLeaves(m.id)}
      {stepTools(m.id, m.id)}
    </div>
  )
  // Pre-v2 journeys keep their steps at the top level (no phase parent). Show them so the
  // author can edit them and organize them into phases.
  const looseLeaves = sorted.filter((b) => b.parentId === null && isLeaf(b))

  const used = new Set(blocks.filter((b) => b.blockType === 'practice').map((b) => b.title))
  const term = query.trim().toLowerCase()
  const pickList = practices
    .filter((p) => !used.has(p.title))
    // Pillar facet: when any Pillar is toggled on, show only practices in those Pillars
    // (preloaded from the chosen Pillar/Focus). Empty filter = the whole library.
    .filter((p) => practiceMatchesSupports(p, pillarFilter))
    .filter((p) => !term || (p.title + ' ' + (p.description ?? '')).toLowerCase().includes(term))
    .slice(0, 30)

  const addPractice = (parentId: string | null, practiceId: string) => {
    setPicker(null)
    setQuery('')
    run(() => addPracticeBlockAction(slug, parentId, practiceId))
  }

  // Replace flow (J4b §9): re-link an existing practice slot to a different library practice.
  const swapPractice = (itemId: string, practiceId: string) => {
    setReplacing(null)
    setQuery('')
    run(() => setBlockPracticeAction(slug, itemId, practiceId))
  }

  // ── The pillar-faceted practice picker panel, shared by the Add-a-practice flow (stepTools) and
  //    the per-slot Replace flow (a practice row). A render function (not a component) so the search
  //    box + Pillar facets keep their state across renders. `onPick` is what to do with the chosen
  //    practice (add a block, or swap this slot's practice); `onClose` dismisses the panel. ──
  const practicePicker = (onPick: (practiceId: string) => void, onClose: () => void) => (
    <div className="mt-2 rounded-card border border-border bg-canvas p-2">
      {/* Pillar facets — tap a Pillar to preload its practices. Unselected Pillars stay
          on screen, greyed, so the whole set is always one tap away (Mind/Body/Spirit/
          Expression). No selection = the whole library. */}
      {pillars.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {pillars.map((pl) => {
            const on = pillarFilter.has(pl.id)
            return (
              <button
                key={pl.id}
                type="button"
                onClick={() => togglePillar(pl.id)}
                aria-pressed={on}
                className={chipClasses(on, `px-2.5 py-1 text-meta ${on ? '' : 'opacity-60 hover:opacity-100'}`)}
              >
                {pl.name}
              </button>
            )
          })}
          {pillarFilter.size > 0 && (
            <button
              type="button"
              onClick={() => setPillarFilter(new Set())}
              className="rounded-pill px-2 py-1 text-meta font-medium text-muted hover:text-text"
            >
              Clear
            </button>
          )}
        </div>
      )}
      <div className="mb-2 flex items-center gap-2">
        <Search className="h-4 w-4 shrink-0 text-subtle" />
        <Input
          variant="seamless"
          autoFocus
          aria-label="Search practices"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search practices…"
          className="w-full text-body-sm text-text"
        />
        <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-subtle hover:text-text"><X className="h-4 w-4" /></button>
      </div>
      <ul className="max-h-56 space-y-0.5 overflow-y-auto">
        {pickList.length === 0 ? (
          <li className="px-2 py-2 text-body-sm text-muted">
            No matching practices.{' '}
            <a href="/practices" target="_blank" rel="noopener noreferrer" className="font-medium text-primary-strong hover:underline">
              Create one in the library
            </a>{' '}
            and it will show up here.
          </li>
        ) : (
          pickList.map((pr) => (
            <li key={pr.id}>
              <button
                type="button"
                disabled={pending}
                onClick={() => onPick(pr.id)}
                className="flex w-full items-center justify-between gap-3 rounded-control px-2 py-1.5 text-left hover:bg-primary-bg/50"
              >
                <span className="min-w-0">
                  <span className="block truncate text-body-sm font-medium text-text">{pr.title}</span>
                  {pr.description && <span className="block truncate text-meta text-muted">{pr.description}</span>}
                </span>
                <Plus className="h-4 w-4 shrink-0 text-primary-strong" />
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  )

  // ── A single editable step (lesson or practice) — used in phases and the loose section. ──
  const LeafRow = (l: EditorBlock) => {
    const isExtra = l.extraCredit
    const isPractice = !isExtra && l.blockType === 'practice'
    const open = openLeaves.has(l.id)
    const anchored = isPractice && isAnchor(l)
    return (
      <li key={l.id} {...dropProps(l)} className={`rounded-card border ${open ? 'p-3' : 'px-3 py-2'} ${isExtra ? 'border-signal/30 bg-signal-bg/20' : 'border-border bg-canvas'}${dropRing(l)}`}>
        <div className="flex flex-wrap items-center gap-2">
          {dragHandle(l)}
          <button
            type="button"
            onClick={() => toggleLeaf(l.id)}
            aria-expanded={open}
            aria-label={open ? 'Collapse step' : 'Expand step'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-subtle hover:text-text"
          >
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
          {isExtra ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-signal/30 bg-signal-bg/60 px-1.5 py-1 text-meta font-medium text-signal-strong" title="Extra credit: a bonus task, above and beyond, that pays Zaps">
              <Award className="h-3.5 w-3.5" /> extra credit
            </span>
          ) : isPractice ? (
            // The Pillar this practice covers, as a tinted chip (J4b §12). Falls back to a neutral
            // "Practice" chip when the slot has no Pillar yet.
            <PillarChip
              slug={l.domainId ? pillarSlugById.get(l.domainId) ?? null : null}
              name={l.domainId ? pillarNameById.get(l.domainId) ?? null : null}
            />
          ) : (
            <select
              defaultValue={LEAF_TYPES.includes(l.blockType as (typeof LEAF_TYPES)[number]) ? l.blockType : 'lesson'}
              onChange={(e) => run(() => updateBlockAction(slug, l.id, { blockType: e.target.value }))}
              className="shrink-0 rounded-md border border-border bg-surface px-1.5 py-1 text-meta text-muted"
            >
              {LEAF_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          )}
          {anchored && (
            // The daily through-line, badged like the extra-credit chip so it reads at a glance.
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-primary/30 bg-primary-bg px-1.5 py-1 text-meta font-medium text-primary-strong" title="Anchor: the daily through-line of this Journey">
              <Anchor className="h-3.5 w-3.5" /> Anchor
            </span>
          )}
          <Input
            defaultValue={l.title}
            onBlur={(e) => run(() => updateBlockAction(slug, l.id, { title: e.target.value }))}
            className="min-w-[8rem] flex-1 px-1.5 py-1.5"
            aria-label={isExtra ? 'Challenge name' : isPractice ? 'Practice step' : 'Lesson title'}
            placeholder={isExtra ? 'Challenge name' : isPractice ? 'Practice step' : 'Lesson title'}
          />
          {isExtra && (
            <label className="flex shrink-0 items-center gap-1 text-meta text-muted" title="Bonus Zaps paid on completion">
              <Zap className="h-3.5 w-3.5 text-signal-strong" aria-hidden />
              <Input
                type="number"
                min={0}
                max={500}
                defaultValue={l.bonusZaps}
                onBlur={(e) => run(() => updateBlockAction(slug, l.id, { bonusZaps: Number(e.target.value) }))}
                className="w-14 px-1.5 py-1 text-meta"
                aria-label="Bonus Zaps"
              />
              Zaps
            </label>
          )}
          <span className="ml-auto flex shrink-0 items-center gap-0.5">
            {isPractice && l.practiceId && (
              // An adopted slot links out to its library practice (opens in a new tab) — J4b §5/§8.
              <a
                href={`/practices/${l.practiceId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-9 w-9 items-center justify-center rounded text-subtle hover:text-primary-strong"
                aria-label="Open this practice in the library"
                title="Open in the library"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button type="button" disabled={pending} onClick={() => run(() => moveBlockAction(slug, l.id, 'up'))} className="flex h-9 w-9 items-center justify-center rounded text-subtle hover:text-text" aria-label="Move up"><ChevronUp className="h-3.5 w-3.5" /></button>
            <button type="button" disabled={pending} onClick={() => run(() => moveBlockAction(slug, l.id, 'down'))} className="flex h-9 w-9 items-center justify-center rounded text-subtle hover:text-text" aria-label="Move down"><ChevronDown className="h-3.5 w-3.5" /></button>
            <button type="button" disabled={pending} onClick={() => run(() => removeBlockAction(slug, l.id))} className="flex h-9 w-9 items-center justify-center rounded text-subtle hover:text-danger" aria-label="Delete step"><Trash2 className="h-3.5 w-3.5" /></button>
          </span>
        </div>
        {open && (
          <>
            <Textarea
              defaultValue={l.body}
              onBlur={(e) => run(() => updateBlockAction(slug, l.id, { body: e.target.value }))}
              rows={2}
              aria-label={isExtra ? 'Challenge details' : isPractice ? 'Note for this practice step' : 'Lesson content'}
              placeholder={isExtra ? 'What is the challenge, and what counts as done?' : isPractice ? 'A note for this practice step (optional).' : 'Lesson content (markdown). Paste a YouTube/Vimeo/video link to embed it.'}
              className="mt-2 resize-y"
            />
            {!isExtra && l.blockType === 'check' && (
              <CheckEditor
                initial={l.check}
                disabled={pending}
                onSave={(cfg) => run(() => updateBlockAction(slug, l.id, { check: cfg }))}
              />
            )}
            {isPractice && (
              <>
                {/* Adopt / Replace (J4b §8–§10). An adopted slot (practice_id set) reads as adopted
                    and offers Replace; an unlinked slot offers "Add a Practice". Both open the same
                    pillar-faceted picker, scoped to THIS block — choosing one re-links the slot. */}
                <div className="mt-2 flex items-center gap-2">
                  {l.practiceId ? (
                    <span className="inline-flex items-center gap-1 text-2xs font-medium text-success" title="This slot adopts a library practice">
                      <Check className="h-3.5 w-3.5" /> Adopted from the library
                    </span>
                  ) : (
                    <>
                      <span className="text-2xs text-muted">No practice yet.</span>
                      {/* Mint a REAL practice from this slot (title + note + Pillar), so it carries a
                          timer and earns Zaps in the player instead of staying an inert block. */}
                      <Button
                        type="button"
                        variant="primarySoft"
                        size="xs"
                        disabled={pending}
                        onClick={() => run(() => mintPracticeForBlockAction(slug, l.id))}
                        className="gap-1"
                        title="Create a real, timer-carrying practice from this slot"
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Make it real
                      </Button>
                    </>
                  )}
                  {practices.length > 0 && (
                    <Button
                      type="button"
                      variant="primarySoft"
                      size="xs"
                      onClick={() => { setReplacing((v) => (v === l.id ? null : l.id)); setQuery('') }}
                      className="gap-1"
                    >
                      {l.practiceId ? <><RefreshCw className="h-3.5 w-3.5" /> Replace</> : <><Plus className="h-3.5 w-3.5" /> Add a Practice</>}
                    </Button>
                  )}
                </div>
                {replacing === l.id &&
                  practicePicker(
                    (practiceId) => swapPractice(l.id, practiceId),
                    () => { setReplacing(null); setQuery('') },
                  )}
                {/* Anchor (Master Template): mark this practice as the daily through-line. Styled like
                    the Adopt/Replace affordances on this row. Only one is expected; turning a new one
                    on notes that an anchor already exists, but never blocks (the orchestrator can
                    enforce uniqueness later). */}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant={anchored ? 'primarySoft' : 'ghost'}
                    size="xs"
                    disabled={pending || !planId}
                    onClick={() => toggleAnchor(l.id, !anchored)}
                    aria-pressed={anchored}
                    title="Anchor: the one daily practice that runs through the whole Journey"
                    className="gap-1"
                  >
                    <Anchor className="h-3.5 w-3.5" /> {anchored ? 'Anchor (daily through-line)' : 'Make this the Anchor'}
                  </Button>
                  {!anchored && anchorBlock && (
                    <span className="text-2xs text-muted">
                      An anchor is already set on {anchorBlock.title || 'another practice'}.
                    </span>
                  )}
                </div>
                <SlotCoaching
                  slug={slug}
                  itemId={l.id}
                  initialPrompt={l.coachingPrompt}
                  initialWarmup={l.settings?.warmup_message ?? null}
                  pillarName={l.domainId ? pillarNameById.get(l.domainId) ?? null : null}
                  disabled={pending}
                />
              </>
            )}
          </>
        )}
      </li>
    )
  }

  // ── A module's leaves (lessons, extra credit, and practices) in stored order, one list. A
  //    practice is a step like any other and sits wherever sort_order puts it (LIVE-689): the J4b
  //    §11 "Practices" group that always drew practices last is gone, because the member's player
  //    never grouped them. Returns null when the parent has no leaves at all. ──
  const renderLeaves = (parentId: string) => {
    const leaves = lessonsOf(parentId)
    if (leaves.length === 0) return null
    return <ul className="mt-3 space-y-2">{leaves.map((l) => LeafRow(l))}</ul>
  }

  // ── A phase's children as the member reads them: runs of steps with each module in its place
  //    between them (builderSegments mirrors the tree's grouping). ──
  const renderPhaseChildren = (phaseId: string) =>
    builderSegments(childrenInOrder(sorted, phaseId)).map((s) =>
      s.kind === 'leaves' ? (
        <ul key={`run:${s.items[0].id}`} className="mt-3 space-y-2">{s.items.map((l) => LeafRow(l))}</ul>
      ) : (
        ModuleGroup(s.block)
      ),
    )

  // ── The add-step controls + practice picker for a parent (a phase, or the loose section).
  //    A render function (not a component) so the search box keeps its state across renders. ──
  const stepTools = (parentId: string | null, pickerKey: string) => (
    <>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="primarySoft"
          size="xs"
          disabled={pending}
          onClick={() => addAndOpen(() => addLessonAction(slug, parentId, 'lesson'))}
          className="gap-1"
        >
          <Plus className="h-4 w-4" /> Add lesson
        </Button>
        {practices.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => { setPicker((v) => (v === pickerKey ? null : pickerKey)); setQuery('') }}
            className="gap-1"
          >
            <Dumbbell className="h-4 w-4" /> Add practice
          </Button>
        )}
        <button
          type="button"
          disabled={pending}
          onClick={() => addAndOpen(() => addExtraCreditAction(slug, parentId))}
          className="inline-flex items-center gap-1 rounded-control px-2 py-1.5 text-body-sm font-medium text-signal-strong hover:bg-signal-bg/50"
          title="A bonus task, above and beyond, that pays Zaps"
        >
          <Award className="h-4 w-4" /> Add extra credit
        </button>
      </div>
      {picker === pickerKey &&
        practicePicker(
          (practiceId) => addPractice(parentId, practiceId),
          () => { setPicker(null); setQuery('') },
        )}
    </>
  )

  const empty = phases.length === 0 && looseLeaves.length === 0

  return (
    <div className="space-y-4">
      {/* The Vera composer now lives full-width at the top of the editor shell (journey-builder),
          above this two-column body, so it is not rendered here. */}

      {/* Section header — identity/title + Vera live in the header above, so this is just the
          curriculum section's label. */}
      <header>
        <h2 className="text-body font-bold text-text">Curriculum</h2>
        <p className="text-body-sm text-muted">Add phases, then fill each with bite-sized lessons and practices.</p>
      </header>

      {empty && (
        <p className="rounded-card border border-dashed border-border p-6 text-center text-body-sm text-muted">
          Nothing here yet. Build it with Vera above, or add your first phase by hand.
        </p>
      )}

      {/* Loose steps (pre-v2 content with no phase) — editable, with a nudge to organize. */}
      {looseLeaves.length > 0 && (
        <section className="rounded-card border border-border bg-surface p-4">
          <div className="mb-1 flex items-center gap-2">
            <Layers className="h-4 w-4 shrink-0 text-subtle" />
            <span className="text-body font-semibold text-text">Steps</span>
          </div>
          <p className="mb-3 text-meta text-muted">
            These steps aren’t in a phase yet. Learners see them as one opening phase. Add phases below to group them into trophy milestones.
          </p>
          <ul className="space-y-2">{looseLeaves.map((l) => LeafRow(l))}</ul>
          {stepTools(null, LOOSE_KEY)}
        </section>
      )}

      {phases.map((p) => {
        const phaseOpen = !closedPhases.has(p.id)
        const stepCount = lessonsOf(p.id).length + modulesOf(p.id).length
        return (
        <section key={p.id} {...dropProps(p)} className={`rounded-card border border-border bg-surface p-4${dropRing(p)}`}>
          <div className="flex flex-wrap items-center gap-2">
            {dragHandle(p)}
            <button
              type="button"
              onClick={() => togglePhase(p.id)}
              aria-expanded={phaseOpen}
              aria-label={phaseOpen ? 'Collapse phase' : 'Expand phase'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-subtle hover:text-text"
            >
              {phaseOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
            <Layers className="h-4 w-4 shrink-0 text-subtle" />
            <Input
              defaultValue={p.title}
              onBlur={(e) => run(() => updateBlockAction(slug, p.id, { title: e.target.value }))}
              className="min-w-[8rem] flex-1 px-1.5 py-1.5 text-body font-semibold"
              aria-label="Phase title"
              placeholder="Phase title"
            />
            <span className="ml-auto flex shrink-0 items-center gap-0.5">
              <span className="mr-1 whitespace-nowrap text-meta text-subtle">{stepCount} {stepCount === 1 ? 'step' : 'steps'}</span>
              <button type="button" disabled={pending} onClick={() => run(() => moveBlockAction(slug, p.id, 'up'))} className="flex h-9 w-9 items-center justify-center rounded text-subtle hover:text-text" aria-label="Move up"><ChevronUp className="h-4 w-4" /></button>
              <button type="button" disabled={pending} onClick={() => run(() => moveBlockAction(slug, p.id, 'down'))} className="flex h-9 w-9 items-center justify-center rounded text-subtle hover:text-text" aria-label="Move down"><ChevronDown className="h-4 w-4" /></button>
              <button type="button" disabled={pending} onClick={() => run(() => removeBlockAction(slug, p.id))} className="flex h-9 w-9 items-center justify-center rounded text-subtle hover:text-danger" aria-label="Delete phase"><Trash2 className="h-4 w-4" /></button>
            </span>
          </div>

          {phaseOpen && (
            <>
              {/* The week's focus (the arc) — Vera fills it from onboarding; editable here. */}
              <Textarea
                defaultValue={p.body}
                onBlur={(e) => run(() => updateBlockAction(slug, p.id, { body: e.target.value }))}
                rows={2}
                aria-label="What this week is about"
                placeholder="What this week is about (its focus). Optional."
                className="mt-3 resize-y text-muted"
              />
              {stepCount === 0 && (
                // An unfilled week: let Vera read the outline + earlier weeks and fill this one. She
                // pulls relevant library practices; the author can also add or create their own below.
                <div className="mt-3">
                  <Button
                    type="button"
                    variant="primarySoft"
                    disabled={pending}
                    onClick={() => coachWeek(p.id)}
                    className="w-full gap-1.5"
                  >
                    <Sparkles className="h-4 w-4" /> {pending ? 'Thinking…' : 'Get questions for this week'}
                  </Button>
                  <p className="mt-1.5 text-center text-2xs text-muted">Use the questions to plan your week, then choose practices or write your own below.</p>
                </div>
              )}
              {weekGuidance[p.id] && <ul role="status" className="mt-2 text-body-sm text-muted">{weekGuidance[p.id].map(q => <li key={q}>{q}</li>)}</ul>}
              {renderPhaseChildren(p.id)}
              {stepTools(p.id, p.id)}
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => addModuleAction(slug, p.id))}
                className="mt-1 inline-flex items-center gap-1 rounded-control px-2 py-1.5 text-body-sm font-medium text-muted hover:bg-surface-elevated"
              >
                <Layers className="h-4 w-4" /> Add module
              </button>
            </>
          )}
        </section>
        )
      })}

      <Button
        type="button"
        disabled={pending}
        onClick={() => run(() => addPhaseAction(slug))}
      >
        <Plus className="h-4 w-4" /> Add phase
      </Button>
    </div>
  )
}
