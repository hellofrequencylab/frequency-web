// Starter Circles — read + parse layer over circle_templates / circle_profiles.
// Server-only (admin client; the column reads are explicitly filtered, e.g.
// is_active for the public gallery). Callers above enforce authz. Coercion is
// defensive: jsonb columns are re-shaped, never trusted raw.
//
// CATALOG GUARD (ADR-864 · ADR-870): circle_templates now also holds Program
// blueprints — Space-owned (owner_space_id set) AND Frequency-run (owner NULL,
// stamped program_only, migration 20270113000000). The LIST reads below filter
// owner_space_id IS NULL **and** program_only = false so a Program blueprint
// never appears in the global Starter Circles rail or the staff catalog. The
// single-template reads (getTemplateById / getTemplateBySlug) stay unfiltered
// on purpose: Remix loads Program blueprints through them when someone starts
// a Chapter.

import type { SupabaseClient } from '@supabase/supabase-js'
import { SITE_URL } from '@/lib/site'
import { createAdminClient } from '@/lib/supabase/admin'
import type { PillarSlug } from '@/lib/pillars'
import {
  type CircleTemplate,
  type CircleCallout,
  type CircleRhythm,
  type PillarsInside,
  type CalloutAnchor,
  CIRCLE_TEMPLATES_FLAG,
} from './templates'

// Untyped admin handle — the repo-wide service-role convention (ADR-246).
// circle_templates / circle_profiles are now in the generated types (regenerated
// with this migration); can move to the typed client in the team's coordinated
// cast-cleanup pass.
function db(): SupabaseClient {
  return createAdminClient()
}

const PILLARS: readonly PillarSlug[] = ['mind', 'body', 'spirit', 'expression']

function asPillar(v: unknown): PillarSlug | null {
  return typeof v === 'string' && (PILLARS as readonly string[]).includes(v) ? (v as PillarSlug) : null
}
function asStrArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}
function asRhythm(v: unknown): CircleRhythm {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  return { text: typeof o.text === 'string' ? o.text : '', length: typeof o.length === 'string' ? o.length : undefined }
}
function asPillarsInside(v: unknown): PillarsInside {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  const out: PillarsInside = {}
  for (const p of PILLARS) if (typeof o[p] === 'string') out[p] = o[p] as string
  return out
}
function asCallouts(v: unknown): CircleCallout[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((c) => {
    if (!c || typeof c !== 'object') return []
    const o = c as Record<string, unknown>
    const title = typeof o.title === 'string' ? o.title : ''
    const body = typeof o.body === 'string' ? o.body : ''
    const anchor = (typeof o.anchor === 'string' ? o.anchor : 'launch') as CalloutAnchor
    return title && body ? [{ anchor, title, body }] : []
  })
}

const TEMPLATE_COLS =
  'id, slug, name, primary_pillar, identity, audience, card, one_liner, about, pillars_inside, meetup, gathering, thread, format, size_label, agreements, recommended_journey_pillar, remix_options, callouts, image_url, is_active, display_order, owner_space_id'

function rowToTemplate(row: Record<string, unknown>): CircleTemplate {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    primaryPillar: asPillar(row.primary_pillar) ?? 'mind',
    identity: String(row.identity ?? ''),
    audience: String(row.audience ?? ''),
    card: String(row.card ?? ''),
    oneLiner: String(row.one_liner ?? ''),
    about: row.about == null ? null : String(row.about),
    pillarsInside: asPillarsInside(row.pillars_inside),
    meetup: asRhythm(row.meetup),
    gathering: asRhythm(row.gathering),
    thread: row.thread == null ? null : String(row.thread),
    format: row.format == null ? null : String(row.format),
    sizeLabel: row.size_label == null ? null : String(row.size_label),
    agreements: asStrArray(row.agreements),
    recommendedJourneyPillar: asPillar(row.recommended_journey_pillar),
    remixOptions: asStrArray(row.remix_options),
    callouts: asCallouts(row.callouts),
    imageUrl: row.image_url == null ? null : ownOriginPath(String(row.image_url)),
    isActive: Boolean(row.is_active),
    displayOrder: typeof row.display_order === 'number' ? row.display_order : 0,
    ownerSpaceId: row.owner_space_id == null ? null : String(row.owner_space_id),
  }
}

// LIVE-3566: a Starter photo stored as an absolute URL on our own site (the Celestial Table row carries
// https://frequencylocal.com/how-assets/...) is refused by the image optimizer, which only allows our own
// files by path, so the card showed a broken image. Serve our own files by path; other hosts pass through.
function ownOriginPath(url: string): string {
  try {
    const own = new URL(SITE_URL).host.replace(/^www\./, '')
    const u = new URL(url)
    return u.host.replace(/^www\./, '') === own ? `${u.pathname}${u.search}` : url
  } catch {
    return url
  }
}

/** Active templates for the member gallery, in display order. Staff-authored
 *  catalog only: Program blueprints (owner_space_id set, or program_only for a
 *  Frequency-run Program, ADR-870) never show here. */
export async function getActiveTemplates(): Promise<CircleTemplate[]> {
  const admin = db()
  const { data } = await admin
    .from('circle_templates')
    .select(TEMPLATE_COLS)
    .eq('is_active', true)
    .is('owner_space_id', null)
    .eq('program_only', false)
    .order('display_order')
  return ((data ?? []) as Record<string, unknown>[]).map(rowToTemplate)
}

/** Every template (operator admin), in display order — active and not. Same
 *  guard: the staff catalog, never a Program blueprint (owned or program_only). */
export async function getAllTemplates(): Promise<CircleTemplate[]> {
  const admin = db()
  const { data } = await admin
    .from('circle_templates')
    .select(TEMPLATE_COLS)
    .is('owner_space_id', null)
    .eq('program_only', false)
    .order('display_order')
  return ((data ?? []) as Record<string, unknown>[]).map(rowToTemplate)
}

export async function getTemplateById(id: string): Promise<CircleTemplate | null> {
  const admin = db()
  const { data } = await admin.from('circle_templates').select(TEMPLATE_COLS).eq('id', id).maybeSingle()
  return data ? rowToTemplate(data as Record<string, unknown>) : null
}

export async function getTemplateBySlug(slug: string): Promise<CircleTemplate | null> {
  const admin = db()
  const { data } = await admin.from('circle_templates').select(TEMPLATE_COLS).eq('slug', slug).maybeSingle()
  return data ? rowToTemplate(data as Record<string, unknown>) : null
}

/** The global master switch (platform_flags). Fail-safe false. */
export async function templatesEnabled(): Promise<boolean> {
  try {
    const admin = db()
    const { data } = await admin.from('platform_flags').select('value').eq('key', CIRCLE_TEMPLATES_FLAG).maybeSingle()
    return Boolean((data as { value?: boolean } | null)?.value)
  } catch {
    return false
  }
}
