// THE FEATURE BUILDER DRAFTS (LIVE-2481): the closed shape of what each builder collects. One list of fields per
// feature, read by the builder (what to ask), the hold cookie (what to keep) and the finish step (what to save), so
// the three cannot disagree. Every field is a short string; anything unknown is dropped and anything long is cut.
// PURE and client-safe.

import { parseGroupSize } from '@/lib/events/group-size'
import { HOME_TZ } from '@/lib/time/home-zone'
import { slugify } from '@/lib/utils'
import { NEW_SPACE_THEME, type MegaThemeId } from '@/lib/theme/mega-theme'
import { PREVIEW_KIT_ORDER } from '@/lib/theme/preview-tokens'
import type { FeatureId } from './catalog'
import { eventCoverSrc } from './covers'

interface DraftField {
  key: string
  max: number
  required?: boolean
  /** A url field keeps only an http(s) address (a bare domain gets https:// in front). */
  url?: boolean
  /** A shaped field keeps only a value of its shape (a real YYYY-MM-DD date, a 24-hour HH:MM time, a weekday code);
   *  anything else is emptied, so a required one then reads as missing. */
  shape?: 'date' | 'time' | 'day' | 'cover' | 'place' | 'capacity'
}

export const DRAFT_FIELDS: Readonly<Record<FeatureId, readonly DraftField[]>> = {
  spotlight: [
    { key: 'name', max: 80, required: true },
    { key: 'line', max: 300, required: true },
    { key: 'link', max: 300, url: true },
  ],
  space: [
    { key: 'name', max: 80, required: true },
    { key: 'handle', max: 40 },
    { key: 'tagline', max: 160, required: true },
    { key: 'type', max: 20 },
  ],
  website: [
    { key: 'name', max: 80, required: true },
    { key: 'headline', max: 120, required: true },
    { key: 'about', max: 600 },
    { key: 'kit', max: 40 },
  ],
  email: [
    { key: 'from', max: 80, required: true },
    { key: 'subject', max: 140, required: true },
    { key: 'body', max: 4000, required: true },
  ],
  // LIVE-3003: one event, posted through createEvent. `place` is an address, a venue or "Online".
  event: [
    { key: 'capacity', max: 7, shape: 'capacity' },
    { key: 'title', max: 120, required: true },
    { key: 'date', max: 20, required: true, shape: 'date' },
    { key: 'time', max: 10, required: true, shape: 'time' },
    { key: 'place', max: 160, required: true, shape: 'place' },
    { key: 'line', max: 300 },
    // LIVE-3482: one of the builder covers (lib/feature-builder/covers.ts), copied onto the event at the finish.
    { key: 'cover', max: 40, shape: 'cover' },
  ],
  // LIVE-3003: a weekly event with no end, on one weekday at one time.
  series: [
    { key: 'title', max: 120, required: true },
    { key: 'day', max: 10, required: true, shape: 'day' },
    { key: 'time', max: 10, required: true, shape: 'time' },
    { key: 'place', max: 160, required: true, shape: 'place' },
    { key: 'line', max: 300 },
    // LIVE-3482: one of the builder covers (lib/feature-builder/covers.ts), copied onto the event at the finish.
    { key: 'cover', max: 40, shape: 'cover' },
  ],
}

export type FeatureDraft = Record<string, string>

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g

/** A link as typed: a bare domain gets https://, anything that is not then an http(s) address is dropped. */
export function cleanLink(raw: string): string {
  const v = raw.trim()
  if (!v) return ''
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`
  try {
    const u = new URL(withScheme)
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.toString() : ''
  } catch {
    return ''
  }
}

/** The weekday codes a series can land on (RFC 5545, as lib/events/repeat-rule.ts reads them), Monday first. */
const SERIES_DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const

function isRealDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

function shaped(shape: DraftField['shape'], v: string): string {
  if (!shape || !v) return v
  if (shape === 'capacity') return /^[1-9][0-9]{0,5}$/.test(v) && typeof parseGroupSize(v) === 'number' ? v : ''
  if (shape === 'date') return isRealDate(v) ? v : ''
  if (shape === 'time') return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : ''
  if (shape === 'cover') return eventCoverSrc(v) ? v : ''
  // A place reads as one: Online, or three or more characters with a letter in them ("1" or ".." is not a venue).
  if (shape === 'place') return /^online$/i.test(v) || (v.length >= 3 && /\p{L}/u.test(v)) ? v : ''
  const day = v.toUpperCase()
  return (SERIES_DAYS as readonly string[]).includes(day) ? day : ''
}

/** The draft cut to its feature's fields. Total: a non-object answers an empty draft. */
export function cleanDraft(feature: FeatureId, raw: unknown): FeatureDraft {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const out: FeatureDraft = {}
  for (const f of DRAFT_FIELDS[feature]) {
    // Existing event drafts omit the optional field entirely.
    if (f.shape === 'capacity' && !Object.hasOwn(src, f.key)) continue
    const v = typeof src[f.key] === 'string' ? (src[f.key] as string).replace(CONTROL, '').trim().slice(0, f.max) : ''
    out[f.key] = f.url ? cleanLink(v) : shaped(f.shape, v)
  }
  return out
}

/** The first required field still empty, or null when the draft can be saved. */
export function missingField(feature: FeatureId, draft: FeatureDraft): string | null {
  for (const f of DRAFT_FIELDS[feature]) if (f.required && !draft[f.key]?.trim()) return f.key
  return null
}

/** The draft from JSON text (a form field), or null when it does not parse or is not complete. */
export function parseDraft(feature: FeatureId, text: unknown): FeatureDraft | null {
  if (typeof text !== 'string' || text.length > 12_000) return null
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  const draft = cleanDraft(feature, raw)
  return missingField(feature, draft) ? null : draft
}

/** A Space handle from what was typed (a handle, else the name): lowercase letters, numbers and single hyphens, 3 to
 *  40 characters. The same shape createSpace accepts; a taken one is retried with a suffix at the finish. */
export function handleFrom(typed: string, name: string): string {
  const slug = (s: string) => slugify(s).slice(0, 40).replace(/-+$/g, '')
  const base = slug(typed) || slug(name) || 'my-space'
  return base.length < 3 ? `${base}-space` : base
}

/** The Space type a builder answer names: the two provisionable types. */
export function spaceTypeFrom(v: string | undefined): 'business' | 'nonprofit' {
  return v === 'nonprofit' ? 'nonprofit' : 'business'
}

/** The look a website builder answer names: one of the preview kits, else New World (the house default). */
export function websiteKitFrom(v: string | undefined): MegaThemeId {
  return v && (PREVIEW_KIT_ORDER as readonly string[]).includes(v) ? (v as MegaThemeId) : NEW_SPACE_THEME
}

/** The wall clock (YYYY-MM-DDTHH:MM) of the next time a weekly series lands: the next `day` at `time` in `timeZone`
 *  after `now`, today when that time is still ahead, else a week out. The shape createEvent's startsAt takes (the same
 *  wall clock the event form sends). Null when the day or time does not read. PURE apart from `now`. */
export function nextSeriesStart(day: string, time: string, now: Date, timeZone = HOME_TZ): string | null {
  const code = shaped('day', day)
  if (!code || !shaped('time', time)) return null
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  )
  const today = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)))
  // getUTCDay counts Sunday as 0; SERIES_DAYS starts on Monday.
  const want = ((SERIES_DAYS as readonly string[]).indexOf(code) + 1) % 7
  let ahead = (want - today.getUTCDay() + 7) % 7
  if (ahead === 0 && time <= `${parts.hour}:${parts.minute}`) ahead = 7
  const on = new Date(today.getTime() + ahead * 86_400_000).toISOString().slice(0, 10)
  return `${on}T${time}`
}
