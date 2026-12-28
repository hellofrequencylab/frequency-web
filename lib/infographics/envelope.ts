import { z } from 'zod'

// THE INFOGRAPHIC ENVELOPE (ADR-1739, L0 of the Theme Element Library). One typed shape for every infographic,
// `{ kind, title, items, source, variant, describe }`, with item shapes from the design package
// (design_handoff/frequency/design_handoff_element_library/assets/infographics/ig-kinds.js). The website blocks
// (components/page-editor/blocks/infographic.tsx) read their editor props through `envelopeFromProps`, Vera (L4)
// will write this shape and nothing else, and the publish check counts its empty numbers.
//
// TRUTHFUL BY CONSTRUCTION (ADR-1739 rule 5). Every number is nullable. A null renders a dashed "needs a number" pill
// and holds Publish; nothing here ever invents a figure. Totals and percentages are computed in code.
// Version 1 of the envelope: an item shape that changes needs a stored-props migration in envelopeFromProps.
// PURE: no React, no Next, so the editor, the renderer, the publish check and the tests read one model.

export const INFOGRAPHIC_KINDS = ['stats', 'steps', 'timeline', 'comparison', 'meter', 'bar', 'donut', 'iconList', 'pictogram', 'quote'] as const
export type InfographicKind = (typeof INFOGRAPHIC_KINDS)[number]

const num = z.number().finite().nullable()
const words = z.string().max(400).default('')

export const INFOGRAPHIC_ITEM_SCHEMAS = {
  stats: z.object({ value: num, unit: words, label: words }),
  steps: z.object({ title: words, line: words, icon: words }),
  timeline: z.object({ date: words, title: words, line: words }),
  comparison: z.object({ label: words, values: z.array(z.union([z.boolean(), z.string().max(80)])).max(6) }),
  meter: z.object({ label: words, current: num, goal: num, unit: words }),
  bar: z.object({ label: words, value: num }),
  donut: z.object({ label: words, value: num }),
  iconList: z.object({ icon: words, title: words, line: words }),
  pictogram: z.object({ label: words, count: num, of: num, icon: words }),
  quote: z.object({ text: words, who: words, role: words }),
} as const

export type InfographicItem<K extends InfographicKind = InfographicKind> = z.infer<(typeof INFOGRAPHIC_ITEM_SCHEMAS)[K]>

/** What each kind offers: its name in the editor, its layouts (the first is the default) and how many items it holds. */
export const INFOGRAPHIC_KIND_META: Readonly<Record<InfographicKind, { label: string; variants: readonly string[]; max: number }>> = {
  stats: { label: 'Numbers', variants: ['grid-4', 'grid-2', 'cards'], max: 8 },
  steps: { label: 'Steps', variants: ['numbered'], max: 6 },
  timeline: { label: 'Timeline', variants: ['vertical'], max: 12 },
  comparison: { label: 'Comparison', variants: ['columns'], max: 12 },
  meter: { label: 'Goal meter', variants: ['tide'], max: 4 },
  bar: { label: 'Bar chart', variants: ['single'], max: 16 },
  donut: { label: 'Donut', variants: ['ring'], max: 6 },
  iconList: { label: 'Icon list', variants: ['rows'], max: 8 },
  pictogram: { label: 'Pictogram', variants: ['icons'], max: 4 },
  quote: { label: 'Pull quote', variants: ['pull'], max: 1 },
}

const base = {
  title: words,
  source: words,
  describe: z.string().max(600).default(''),
  note: words,
}

/** The envelope, one branch per kind. Kind-level extras: `done` (steps), `columns` + `highlight` (comparison), `highlight` +
 *  `height` (bar). Indexes are zero-based, as in the package. */
export const infographicSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('stats'), variant: z.enum(['grid-4', 'grid-2', 'cards']).default('grid-4'), items: z.array(INFOGRAPHIC_ITEM_SCHEMAS.stats).max(8), ...base }),
  z.object({ kind: z.literal('steps'), variant: z.literal('numbered').default('numbered'), done: z.number().int().min(0).nullable().default(null), items: z.array(INFOGRAPHIC_ITEM_SCHEMAS.steps).max(6), ...base }),
  z.object({ kind: z.literal('timeline'), variant: z.literal('vertical').default('vertical'), items: z.array(INFOGRAPHIC_ITEM_SCHEMAS.timeline).max(12), ...base }),
  z.object({ kind: z.literal('comparison'), variant: z.literal('columns').default('columns'), columns: z.array(z.string().max(60)).max(6).default([]), highlight: z.number().int().min(0).nullable().default(null), items: z.array(INFOGRAPHIC_ITEM_SCHEMAS.comparison).max(12), ...base }),
  z.object({ kind: z.literal('meter'), variant: z.literal('tide').default('tide'), items: z.array(INFOGRAPHIC_ITEM_SCHEMAS.meter).max(4), ...base }),
  z.object({ kind: z.literal('bar'), variant: z.literal('single').default('single'), highlight: z.number().int().min(0).nullable().default(null), height: z.number().int().min(80).max(400).default(150), items: z.array(INFOGRAPHIC_ITEM_SCHEMAS.bar).max(16), ...base }),
  z.object({ kind: z.literal('donut'), variant: z.literal('ring').default('ring'), items: z.array(INFOGRAPHIC_ITEM_SCHEMAS.donut).max(6), ...base }),
  z.object({ kind: z.literal('iconList'), variant: z.literal('rows').default('rows'), items: z.array(INFOGRAPHIC_ITEM_SCHEMAS.iconList).max(8), ...base }),
  z.object({ kind: z.literal('pictogram'), variant: z.literal('icons').default('icons'), items: z.array(INFOGRAPHIC_ITEM_SCHEMAS.pictogram).max(4), ...base }),
  z.object({ kind: z.literal('quote'), variant: z.literal('pull').default('pull'), items: z.array(INFOGRAPHIC_ITEM_SCHEMAS.quote).max(1), ...base }),
])

export type Infographic = z.infer<typeof infographicSchema>

// ── Editor props to envelope ─────────────────────────────────────────────────────────────────────

type Props = Record<string, unknown>

const str = (v: unknown, max = 400): string => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')

/** A typed figure as a number, or null when it holds none. "1,200" is 1200, "4.9" is 4.9, "" and "about ten" are null. */
export function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string') return null
  const t = v.trim().replace(/,/g, '')
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** A zero-based index typed by an owner who counts from one ("2" is the second column). */
const oneBased = (v: unknown): number | null => {
  const n = toNumber(v)
  return n !== null && n >= 1 ? Math.floor(n) - 1 : null
}

/** A comparison cell: yes / no become a mark, anything else is shown as typed. */
function cell(v: string): boolean | string {
  const t = v.trim()
  if (/^(yes|y|true|✓)$/i.test(t)) return true
  if (/^(no|n|false|-|—)$/i.test(t)) return false
  return t.slice(0, 80)
}

const lines = (v: unknown): string[] => str(v, 2000).split('\n').map((l) => l.trim()).filter(Boolean)

function itemFrom(kind: InfographicKind, raw: Props): InfographicItem {
  switch (kind) {
    case 'stats': return { value: toNumber(raw.value), unit: str(raw.unit), label: str(raw.label) }
    case 'steps': return { title: str(raw.title), line: str(raw.line), icon: str(raw.icon) }
    case 'timeline': return { date: str(raw.date), title: str(raw.title), line: str(raw.line) }
    case 'comparison': return { label: str(raw.label), values: lines(raw.values).slice(0, 6).map(cell) }
    case 'meter': return { label: str(raw.label), current: toNumber(raw.current), goal: toNumber(raw.goal), unit: str(raw.unit) }
    case 'bar': return { label: str(raw.label), value: toNumber(raw.value) }
    case 'donut': return { label: str(raw.label), value: toNumber(raw.value) }
    case 'iconList': return { icon: str(raw.icon), title: str(raw.title), line: str(raw.line) }
    case 'pictogram': return { label: str(raw.label), count: toNumber(raw.count), of: toNumber(raw.of), icon: str(raw.icon) }
    case 'quote': return { text: str(raw.text), who: str(raw.who), role: str(raw.role) }
  }
}

/** The envelope a block's stored props describe. Never throws: a stored page that predates a rule still renders, and
 *  anything the schema refuses falls back to the kind with no items. */
export function envelopeFromProps(kind: InfographicKind, props: Props): Infographic {
  const meta = INFOGRAPHIC_KIND_META[kind]
  const items = (Array.isArray(props.items) ? props.items : []).filter((i): i is Props => !!i && typeof i === 'object').slice(0, meta.max).map((i) => itemFrom(kind, i))
  const variant = meta.variants.includes(str(props.variant)) ? str(props.variant) : meta.variants[0]
  const draft: Props = { kind, variant, items, title: str(props.title), source: str(props.source), describe: str(props.describe, 600), note: str(props.note) }
  if (kind === 'steps') draft.done = toNumber(props.done) !== null ? Math.max(0, Math.floor(toNumber(props.done) as number)) : null
  if (kind === 'comparison') { draft.columns = lines(props.columns).slice(0, 6); draft.highlight = oneBased(props.highlight) }
  if (kind === 'bar') { draft.highlight = oneBased(props.highlight); const h = toNumber(props.height); draft.height = h === null ? 150 : Math.min(400, Math.max(80, Math.round(h))) }
  const parsed = infographicSchema.safeParse(draft)
  return parsed.success ? parsed.data : infographicSchema.parse({ kind, items: [] })
}

// ── Truth and text ───────────────────────────────────────────────────────────────────────────────

/** The numbers this figure still needs. Each one holds Publish (ADR-1739 rule 5). */
export function missingNumbers(env: Infographic): number {
  switch (env.kind) {
    case 'stats': case 'bar': case 'donut': return env.items.filter((i) => i.value === null).length
    case 'meter': return env.items.reduce((n, i) => n + (i.current === null ? 1 : 0) + (i.goal === null ? 1 : 0), 0)
    case 'pictogram': return env.items.filter((i) => i.count === null).length
    default: return 0
  }
}

/** Is this block type one of the infographic blocks? */
export const isInfographicType = (type: string): boolean => /^Infographic[A-Z]/.test(type)

/** The block type for a kind (`stats` is `InfographicStats`), and back. */
export const infographicType = (kind: InfographicKind): string => `Infographic${kind[0].toUpperCase()}${kind.slice(1)}`
export function kindOfType(type: string): InfographicKind | null {
  return INFOGRAPHIC_KINDS.find((k) => infographicType(k) === type) ?? null
}

/** Empty numbers on one stored infographic block (0 for any other block). The publish check sums these. */
export function blockMissingNumbers(block: { type: string; props: Props }): number {
  const kind = kindOfType(block.type)
  return kind ? missingNumbers(envelopeFromProps(kind, block.props)) : 0
}

/** A number as people read it: 1200 is "1,200". */
export const formatNumber = (n: number): string => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** Shares of the whole, computed in code (donut). Rounded; a figure with no number has no share. */
export function shares(values: readonly (number | null)[]): (number | null)[] {
  const total = values.reduce<number>((a, v) => a + (v ?? 0), 0)
  return values.map((v) => (v === null ? null : total > 0 ? Math.round((v / total) * 100) : 0))
}

/** One row of the "See the data" table: what the row is, and its value in words. */
export function dataRows(env: Infographic): [string, string][] {
  switch (env.kind) {
    case 'stats': return env.items.map((i) => [i.label, i.value === null ? 'needs a number' : `${formatNumber(i.value)}${i.unit ? ` ${i.unit}` : ''}`])
    case 'bar': return env.items.map((i) => [i.label, i.value === null ? 'needs a number' : formatNumber(i.value)])
    case 'donut': { const s = shares(env.items.map((i) => i.value)); return env.items.map((i, n) => [i.label, i.value === null ? 'needs a number' : `${formatNumber(i.value)} (${s[n]}%)`]) }
    case 'meter': return env.items.map((i) => [i.label, i.current === null || i.goal === null ? 'needs a number' : `${formatNumber(i.current)} of ${formatNumber(i.goal)}${i.unit ? ` ${i.unit}` : ''}`])
    case 'pictogram': return env.items.map((i) => [i.label, i.count === null ? 'needs a number' : `${formatNumber(i.count)} in ${formatNumber(i.of ?? 10)}`])
    case 'steps': return env.items.map((i, n) => [`${n + 1}. ${i.title}`, i.line])
    case 'timeline': return env.items.map((i) => [i.date, [i.title, i.line].filter(Boolean).join(', ')])
    case 'iconList': return env.items.map((i) => [i.title, i.line])
    case 'comparison': return env.items.map((i) => [i.label, i.values.map((v, n) => `${env.columns[n] ? `${env.columns[n]}: ` : ''}${v === true ? 'yes' : v === false ? 'no' : v}`).join(', ')])
    case 'quote': return env.items.map((i) => [i.text, [i.who, i.role].filter(Boolean).join(', ')])
  }
}

/** The figure as plain text (screen readers when `describe` is empty, search, Vera's read of the page). */
export function infographicText(env: Infographic): string {
  const rows = dataRows(env).map(([a, b]) => (b ? `${a}: ${b}` : a)).filter(Boolean)
  return [env.title, ...rows, env.source ? `Source: ${env.source}` : ''].filter(Boolean).join('. ')
}

/** What a screen reader hears: the owner's words, or the data said plainly when there are none. */
export const describeFor = (env: Infographic): string => env.describe || infographicText(env)

// ── Starting points ──────────────────────────────────────────────────────────────────────────────

/** Each kind's starting point. Words only: the numbers are empty, never sample figures (ADR-1739 rule 5), so a new
 *  block shows its "needs a number" pills until the owner types real ones. */
export const INFOGRAPHIC_STARTERS: Readonly<Record<InfographicKind, Props>> = {
  stats: { title: 'Our year in numbers', variant: 'grid-4', items: [{ value: '', label: 'Gatherings' }, { value: '', label: 'People who came' }, { value: '', label: 'New hosts' }, { value: '', unit: '%', label: 'Came back' }] },
  steps: { title: 'How it works in 3 steps', items: [{ title: 'Find a time', line: 'Pick one that suits you' }, { title: 'Show up', line: 'Check in at the door' }, { title: 'Come back', line: 'Same time next week' }] },
  timeline: { title: 'The day', items: [{ date: '9:00am', title: 'Arrive and settle' }, { date: '10:00am', title: 'First session' }, { date: '12:30pm', title: 'Lunch together' }] },
  comparison: { title: 'Ways to join', columns: 'Drop in\nMonthly', highlight: '2', items: [{ label: 'Weekly sessions', values: 'yes\nyes' }, { label: 'Members nights', values: 'no\nyes' }, { label: 'Price', values: '\n' }] },
  meter: { title: 'Our goal', items: [{ label: 'Raised so far', current: '', goal: '', unit: 'dollars' }] },
  bar: { title: 'Visits by month', items: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'].map((label) => ({ label, value: '' })) },
  donut: { title: 'Who came', items: [{ label: 'Regulars', value: '' }, { label: 'First timers', value: '' }, { label: 'Guests', value: '' }] },
  iconList: { title: 'What your gift does', items: [{ icon: 'tip', title: 'A small gift', line: 'What it pays for' }, { icon: 'space', title: 'A bigger gift', line: 'What it pays for' }, { icon: 'host', title: 'The biggest gift', line: 'What it pays for' }] },
  pictogram: { title: 'What changed', items: [{ count: '', of: '10', icon: 'user', label: 'people met someone new' }] },
  quote: { items: [{ text: 'Words a real person said about you.', who: 'Their name', role: 'How they know you' }] },
}
