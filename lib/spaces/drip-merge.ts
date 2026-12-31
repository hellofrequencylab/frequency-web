// DRIP MERGE FIELDS (LIVE-2936, owner ask 2026-12-02): the PURE half of filling a drip step's
// {{tokens}} at send time, in both marketing and personal mode. Framework-free so the runner, the
// sequences panel's hint and the tests share one list. The runner (lib/spaces/drip-runner.ts) reads the
// contact's name and the enrollment's personal_line + context, builds the values here, then fills the
// subject and body.
//
// Two kinds of field. {{first_name}} and {{call_link}} always have a value ("there" and the walkthrough
// booking link), so they are replaced in place. {{personal_line}}, {{event_name}} and {{claim_link}} come
// from the enrollment and may be empty: in a body the token's WHOLE LINE goes, so an email never carries a
// bare token or a sentence with a hole in it; in a subject the token just goes. An unknown token is left
// alone, so a typo shows up in the test send instead of vanishing.

import { usableFirstName } from '@/lib/email-studio/send-check'

/** The fields a step can use, in the order the sequences panel lists them. */
export const DRIP_MERGE_FIELDS = [
  'first_name',
  'personal_line',
  'event_name',
  'service_name',
  'claim_link',
  'call_link',
  // Starter plans (owner 2026-12-30): an app page plan a visitor emailed to themselves (lib/starter-plans).
  'plan_name',
  'plan_link',
  'plan_left',
  'plan_tip',
] as const

type DripMergeKey = (typeof DRIP_MERGE_FIELDS)[number]
export type DripMergeValues = Record<DripMergeKey, string>

const KNOWN = new Set<string>(DRIP_MERGE_FIELDS)
const TOKEN = /\{\{\s*([a-z_]+)\s*\}\}/g
const FIRST_NAME_FALLBACK = 'there'

function str(v: unknown): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
}

/** The first word of a display name when it reads as a person's first name, else '' (a blank name, an email
 *  address, or a business, title or article word: "Oceanside", "The", "Dr." never open a note, LIVE-3052). */
function firstWord(name: unknown): string {
  const s = str(name)
  // "there" is the chosen greeting for a lead with no name (LIVE-3051 sets it on purpose): keep it, never fall through.
  if (s.toLowerCase() === FIRST_NAME_FALLBACK) return FIRST_NAME_FALLBACK
  return (usableFirstName(s) ?? '').slice(0, 40)
}

/** An http(s) link, or '' (a context value that is not a link never goes out as one). */
function link(v: unknown): string {
  const s = str(v)
  return /^https?:\/\/\S+$/i.test(s) ? s : ''
}

/**
 * The values a step is filled with, from what the runner knows about one enrollment. First name: the
 * enrollment's context first_name, else the first word of its context name, else of the contact's display
 * name, else "there". Event name and claim link come from the enrollment's context when present.
 */
export function dripMergeValues(src: {
  contactName?: string | null
  personalLine?: string | null
  context?: Record<string, unknown> | null
  callLink: string
}): DripMergeValues {
  const ctx = src.context && typeof src.context === 'object' ? src.context : {}
  return {
    first_name:
      firstWord(ctx.first_name) || firstWord(ctx.name) || firstWord(src.contactName) || FIRST_NAME_FALLBACK,
    personal_line: str(src.personalLine),
    event_name: str(ctx.event_name).slice(0, 200),
    // EMAIL-134: a booking follow-up names what was booked (EMAIL-131 writes it onto the enrollment).
    service_name: str(ctx.service_name).slice(0, 200),
    claim_link: link(ctx.claim_link),
    call_link: link(src.callLink),
    plan_name: str(ctx.plan_name).slice(0, 80),
    plan_link: link(ctx.plan_link),
    plan_left: str(ctx.plan_left).slice(0, 400),
    plan_tip: str(ctx.plan_tip).slice(0, 400),
  }
}

/**
 * Fill every known {{token}} in `text`. `inline` (a subject) replaces an empty field with nothing; the
 * default (a body) drops each line that holds an empty field, then closes the gap it leaves. Pure.
 */
export function fillDripMergeFields(text: string, values: DripMergeValues, opts: { inline?: boolean } = {}): string {
  const src = text ?? ''
  if (!src.includes('{{')) return src
  const valueOf = (key: string) => (KNOWN.has(key) ? values[key as DripMergeKey] : null)
  const replace = (s: string) =>
    s.replace(TOKEN, (whole, key: string) => {
      const v = valueOf(key)
      return v === null ? whole : v
    })

  if (opts.inline) return replace(src).replace(/\s+/g, ' ').trim()

  let dropped = false
  const kept = src.split('\n').filter((line) => {
    const empty = [...line.matchAll(TOKEN)].some((m) => valueOf(m[1]) === '')
    if (empty) dropped = true
    return !empty
  })
  const out = replace(kept.join('\n'))
  return dropped ? out.replace(/\n{3,}/g, '\n\n').trim() : out
}

/** EMAIL-202: fill a designed step's compiled HTML. Every known {{token}} becomes its value, HTML-escaped, and an empty
 *  field becomes nothing (the compiled HTML has no lines to drop). An unknown token is left alone, as in the body. Pure. */
export function fillDripMergeFieldsHtml(html: string, values: DripMergeValues): string {
  const src = html ?? ''
  if (!src.includes('{{')) return src
  const esc = (v: string) =>
    v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
  return src.replace(TOKEN, (whole, key: string) => (KNOWN.has(key) ? esc(values[key as DripMergeKey]) : whole))
}

// ── TRACKED LINKS (LIVE-3040) ────────────────────────────────────────────────────────────────────────
// A personal step's links go out as /q short links (lib/spaces/drip-links.ts). The short link's target carries
// these tags, so a click, a booking or a claim says which sequence and which step it came from. Pure.

/** The two link fields a personal step can hold. */
export const DRIP_LINK_FIELDS = ['claim_link', 'call_link'] as const
type DripLinkField = (typeof DRIP_LINK_FIELDS)[number]

/** The short link's source tag: every link of one sequence shares it, so clicks add up per sequence. */
export function dripLinkSourceTag(sequenceId: string): string {
  return `outreach-${sequenceId.replace(/[^a-z0-9]/gi, '').slice(0, 8).toLowerCase()}`
}

/** `url` with the outreach tags added: which sequence, which step, which link. Leaves an unparsable url alone. */
export function dripTrackedTarget(url: string, opts: { sequenceId: string; stepOrder: number; field: DripLinkField }): string {
  try {
    const u = new URL(url)
    u.searchParams.set('utm_source', 'outreach')
    u.searchParams.set('utm_medium', 'email')
    u.searchParams.set('utm_campaign', dripLinkSourceTag(opts.sequenceId))
    u.searchParams.set('utm_content', `step${Math.max(1, Math.floor(opts.stepOrder))}-${opts.field === 'claim_link' ? 'claim' : 'call'}`)
    return u.toString()
  } catch {
    return url
  }
}

/** The short link's title: one row per person, step and link, so a click names who clicked. */
export function dripLinkTitle(opts: { enrollmentId: string; stepOrder: number; field: DripLinkField }): string {
  return `Outreach ${opts.enrollmentId} step ${opts.stepOrder} ${opts.field === 'claim_link' ? 'claim' : 'call'}`
}
