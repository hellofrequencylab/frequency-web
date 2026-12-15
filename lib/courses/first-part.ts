// PURE: the first part of a course (its first top-level phase) with every step in reading order, for the public
// Week 1 page. Containers (phase, module) are walked, not shown; practice steps fall back to their title.
import type { JourneyPlanItem } from '@/lib/journey-plans'

interface CoursePartStep {
  id: string
  title: string
  kind: string
  minutes: number | null
  body: string
}

export interface CoursePart {
  title: string
  /** The phase's own intro line(s). */
  intro: string | null
  steps: CoursePartStep[]
}

// block_type is typed narrower than the stored values (phase and module are stored, lib/journeys/block-order.ts).
const kind = (i: JourneyPlanItem): string => (i.block_type as string | null | undefined) ?? 'practice'
const isContainer = (t: string) => t === 'phase' || t === 'module'
const bySort = (a: JourneyPlanItem, b: JourneyPlanItem) => (a.sort_order ?? 0) - (b.sort_order ?? 0)

export function firstPart(items: JourneyPlanItem[]): CoursePart | null {
  const top = items.filter((i) => !i.parent_id && kind(i) === 'phase').sort(bySort)[0]
  if (!top) return null
  const children = new Map<string, JourneyPlanItem[]>()
  for (const i of items) {
    if (!i.parent_id) continue
    const list = children.get(i.parent_id) ?? []
    list.push(i)
    children.set(i.parent_id, list)
  }
  const steps: CoursePartStep[] = []
  const walk = (id: string) => {
    for (const c of (children.get(id) ?? []).sort(bySort)) {
      if (isContainer(kind(c))) walk(c.id)
      else
        steps.push({
          id: c.id,
          title: c.title ?? c.practice?.title ?? 'Step',
          kind: kind(c),
          minutes: c.est_minutes ?? null,
          body: (c.body ?? c.note ?? c.practice?.description ?? '').trim(),
        })
    }
  }
  walk(top.id)
  if (steps.length === 0) return null
  return { title: top.title ?? 'Week 1', intro: top.body?.trim() || null, steps }
}

export type PreviewBlock = { kind: 'p'; text: string } | { kind: 'list'; items: string[] }

export interface PartPreview {
  /** The step the excerpt comes from (the part's first lesson, else its first step with a body). */
  stepId: string
  title: string
  /** The step's opening, as plain-text paragraphs and lists (no Markdown marks). */
  blocks: PreviewBlock[]
  /** True when the excerpt stops before the step does. */
  cut: boolean
}

/** Markdown marks dropped for a plain-text excerpt: emphasis, inline code, and links reduced to their words. */
const plain = (s: string) =>
  s
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]+/g, '')
    .replace(/^#+\s*/, '')
    .trim()

const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/
const isList = (para: string) => LIST_ITEM.test(para)

const toBlock = (para: string): PreviewBlock =>
  isList(para)
    ? { kind: 'list', items: para.split('\n').filter((l) => LIST_ITEM.test(l)).map((l) => plain(l.replace(LIST_ITEM, ''))) }
    : { kind: 'p', text: plain(para.replace(/\n+/g, ' ')) }

const blockLength = (b: PreviewBlock) => (b.kind === 'p' ? b.text.length : b.items.join(' ').length)

/**
 * PURE: a short taste of a part for its public preview (owner 2026-12-15: "Preview the first week" with a truncated
 * version, not the whole week on the page). The opening of the part's first lesson (else its first step with a body),
 * whole paragraphs and lists only, up to about `max` characters. Never a cut sentence.
 */
export function partPreview(part: CoursePart, max = 900): PartPreview | null {
  const withBody = part.steps.filter((s) => s.body)
  const step = withBody.find((s) => s.kind === 'lesson') ?? withBody[0]
  if (!step) return null
  const paras = step.body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
  const blocks: PreviewBlock[] = []
  let used = 0
  for (const para of paras) {
    const b = toBlock(para)
    const len = blockLength(b)
    const prev = blocks[blocks.length - 1]
    const leadIn = prev?.kind === 'p' && prev.text.endsWith(':') && b.kind === 'list'
    // Over budget stops the taste, unless this list is what the paragraph before it introduced.
    if (blocks.length > 0 && used + len > max && !leadIn) break
    blocks.push(b)
    used += len
  }
  // Never end the taste on a lead-in ("It runs on PULSE:") whose list was cut away.
  const last = blocks[blocks.length - 1]
  if (blocks.length > 1 && last.kind === 'p' && last.text.endsWith(':')) blocks.pop()
  return { stepId: step.id, title: step.title, blocks, cut: blocks.length < paras.length }
}
