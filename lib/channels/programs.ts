// Programs on Channels (ADR-864) — the data layer.
//
// The model, in one breath: a Program IS a Channel that carries a blueprint.
//   - PROGRAM  = a `topical_channels` row with `template_id` set (the Chapter
//     blueprint, a `circle_templates` row). `owner_space_id` says who runs it:
//     NULL = Frequency-run, set = a Space-run Program.
//   - CHAPTER  = a circle with `topical_channel_id` pointing at the Program's
//     channel. Nothing new is invented: "Start a Chapter" reuses the Remix
//     lifecycle (remixTemplate -> private draft -> publish), with the draft
//     stamped into the channel so it lands there when it goes live.
//   - A Space-run Program is born by snapshotting the Space's flagship circle
//     into a Space-owned blueprint and stamping that circle in as Chapter one.
//
// Server-only (admin client). AUTHZ IS THE CALLER'S JOB: the action layer
// verifies space manage access before calling, exactly like the Remix flow.

import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { slugify } from '@/lib/utils'
import { distanceKm } from '@/lib/distance'
import { remixTemplate } from '@/lib/circles/remix'
import {
  anyChannelFilter,
  normalizeCircleChannelIds,
  withChannelAdded,
  withChannelFirst,
  withoutChannel,
} from '@/lib/circles/channels'
import { readCircleChannelIds, secondaryCircleIds, writeCircleChannels } from '@/lib/circles/channel-carriers'
import { NOT_TAKING_CHAPTERS, ProgramRefusal } from '@/lib/programs/refusal'

// Untyped admin handle — the repo-wide service-role convention (ADR-246),
// mirroring lib/circles/templates-data.ts.
function db(): SupabaseClient {
  return createAdminClient()
}

export interface ProgramChannel {
  id: string
  name: string
  slug: string
  description: string | null
  coverImage: string | null
  category: string
  ownerSpaceId: string | null
  templateId: string
  /** The retire/pause switch (topical_channels.is_active). False = the Channel
   *  page 404s and startChapter refuses new Chapters (ADR-865). */
  isActive: boolean
  /** The Space Plan this Program was produced from (topical_channels.space_plan_id, PROG-CAL9).
   *  NULL for every Program built outside the Pencil / Planning / Production spine. */
  spacePlanId: string | null
}

export interface ChapterSummary {
  id: string
  name: string
  slug: string
  type: 'in-person' | 'online'
  status: string
  city: string | null
  neighborhood: string | null
  latitude: number | null
  longitude: number | null
  memberCount: number
  memberCap: number
  distanceKm: number | null
}

const CHANNEL_COLS =
  'id, name, slug, description, cover_image, category, owner_space_id, template_id, is_active, space_plan_id'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A channel row is a Program when it carries a blueprint. */
export function isProgram(row: { template_id?: string | null }): boolean {
  return typeof row.template_id === 'string' && row.template_id.length > 0
}

function rowToProgram(row: Record<string, unknown>): ProgramChannel {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    description: row.description == null ? null : String(row.description),
    coverImage: row.cover_image == null ? null : String(row.cover_image),
    category: String(row.category),
    ownerSpaceId: row.owner_space_id == null ? null : String(row.owner_space_id),
    templateId: String(row.template_id),
    isActive: row.is_active !== false,
    spacePlanId: row.space_plan_id == null ? null : String(row.space_plan_id),
  }
}

/** Unique slug within a table (mirrors uniqueCircleSlug in lib/circles/remix.ts):
 *  slugify, one collision check, random suffix on a hit. */
async function uniqueSlugIn(admin: SupabaseClient, table: string, base: string, fallback: string): Promise<string> {
  let slug = slugify(base) || fallback
  const { data } = await admin.from(table).select('id').eq('slug', slug).maybeSingle()
  if (data) slug = `${slug}-${Math.random().toString(36).slice(2, 5)}`
  return slug
}

/** Load a channel by id or slug and return it AS a Program, or null when it is not one. */
export async function getProgram(idOrSlug: string): Promise<ProgramChannel | null> {
  const admin = db()
  const col = UUID_RE.test(idOrSlug) ? 'id' : 'slug'
  const { data } = await admin.from('topical_channels').select(CHANNEL_COLS).eq(col, idOrSlug).maybeSingle()
  const row = data as Record<string, unknown> | null
  if (!row || !isProgram(row as { template_id?: string | null })) return null
  return rowToProgram(row)
}

/** What reading a Space's Programs came back with. `ok: false` is a read that FAILED, which is
 *  not the same thing as a Space with no Program: a screen must say so and offer another try,
 *  never "No Program yet" (round 5). */
type SpaceProgramsRead = { ok: true; programs: ProgramChannel[] } | { ok: false }

/** Programs a Space runs (owner_space_id = spaceId), telling a failed read from an empty list.
 *  Every screen that decides between "create your Program" and "here is your Program" reads
 *  through this. Never throws. */
export async function readSpacePrograms(spaceId: string): Promise<SpaceProgramsRead> {
  try {
    const { data, error } = await db()
      .from('topical_channels')
      .select(CHANNEL_COLS)
      .eq('owner_space_id', spaceId)
      .order('display_order')
    if (error) {
      console.error('[programs.readSpacePrograms] read failed', error.message)
      return { ok: false }
    }
    return {
      ok: true,
      programs: ((data ?? []) as Record<string, unknown>[])
        .filter((row) => isProgram(row as { template_id?: string | null }))
        .map(rowToProgram),
    }
  } catch (err) {
    console.error('[programs.readSpacePrograms] read threw', err instanceof Error ? err.message : err)
    return { ok: false }
  }
}

/** Programs a Space runs, as a plain list. A FAILED read comes back empty here, so use this only
 *  where empty and unknown may be treated alike. A screen, and anything that decides what to
 *  write, uses readSpacePrograms. */
export async function listSpacePrograms(spaceId: string): Promise<ProgramChannel[]> {
  const read = await readSpacePrograms(spaceId)
  return read.ok ? read.programs : []
}

/** Chapters of a Program: the circles in the channel, status
 *  forming|active, biggest rooms first. distanceKm stays null here; callers
 *  with a viewer location run the result through rankChaptersNear. */
export async function listChapters(channelId: string): Promise<ChapterSummary[]> {
  const read = await readChapters(channelId)
  return read.ok ? read.chapters : []
}

/** The same list, telling a read that FAILED from a Program with no Chapters, so a screen can
 *  say "could not load" and offer another try instead of "No Chapters yet" (round 5). Never throws. */
export async function readChapters(channelId: string): Promise<{ ok: true; chapters: ChapterSummary[] } | { ok: false }> {
  try {
    return { ok: true, chapters: await loadChapters(channelId) }
  } catch (err) {
    console.error('[programs.readChapters] read failed', err instanceof Error ? err.message : err)
    return { ok: false }
  }
}

/** Throws when the Circles cannot be read. */
async function loadChapters(channelId: string): Promise<ChapterSummary[]> {
  const admin = db()
  // A Chapter is a Circle carrying the Program's Channel in ANY of its three places (LIVE-666).
  const secondary = await secondaryCircleIds(admin, channelId)
  const { data, error } = await admin
    .from('circles')
    .select('id, name, slug, type, status, city, neighborhood, latitude, longitude, member_count, member_cap')
    .or(anyChannelFilter(channelId, secondary))
    .in('status', ['forming', 'active'])
    .order('member_count', { ascending: false })
  if (error) throw new Error(error.message)
  // Every published Circle carrying the Channel is a Chapter, listed automatically, biggest rooms
  // first (ADR-2041). Nobody hides, reorders or approves one.
  const chapters: ChapterSummary[] = ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    type: row.type === 'online' ? 'online' : 'in-person',
    status: String(row.status),
    city: row.city == null ? null : String(row.city),
    neighborhood: row.neighborhood == null ? null : String(row.neighborhood),
    latitude: typeof row.latitude === 'number' ? row.latitude : null,
    longitude: typeof row.longitude === 'number' ? row.longitude : null,
    memberCount: typeof row.member_count === 'number' ? row.member_count : 0,
    memberCap: typeof row.member_cap === 'number' ? row.member_cap : 0,
    distanceKm: null,
  }))
  return chapters
}

/** PURE "find one near you"": fill distanceKm (lib/distance Haversine) and sort
 *  nearest-first. Chapters without coordinates keep distanceKm null and sort
 *  last, in their incoming order (stable). Never mutates the input. */
export function rankChaptersNear(chapters: ChapterSummary[], lat: number, lng: number): ChapterSummary[] {
  const located: ChapterSummary[] = []
  const unlocated: ChapterSummary[] = []
  for (const chapter of chapters) {
    if (chapter.latitude != null && chapter.longitude != null) {
      located.push({ ...chapter, distanceKm: distanceKm(lat, lng, chapter.latitude, chapter.longitude) })
    } else {
      unlocated.push({ ...chapter, distanceKm: null })
    }
  }
  // Array.prototype.sort is stable, so equal distances keep their incoming order.
  located.sort((a, b) => (a.distanceKm as number) - (b.distanceKm as number))
  return [...located, ...unlocated]
}

/** Start a Chapter: remix the Program's blueprint into a private draft the
 *  starter owns, stamped into the Program's channel so it lands there when
 *  published. Throws when the channel is not a Program. */
export async function startChapter(input: {
  attemptKey?: string
  channelId: string
  profileId: string
}): Promise<{ circleId: string; slug: string }> {
  const admin = db()
  const { data } = await admin
    .from('topical_channels')
    .select('id, template_id, is_active')
    .eq('id', input.channelId)
    .maybeSingle()
  const channel = data as { id: string; template_id: string | null; is_active: boolean } | null
  // Every "no" below is a ProgramRefusal: the action layer hands its line to the page as data,
  // because a thrown message does not survive a production build (lib/programs/refusal.ts).
  if (!channel) throw new ProgramRefusal('That Channel is not available.')
  // is_active is the retire switch: the page 404s an inactive channel, but this
  // action is directly callable, so the switch must hold here too (review fix,
  // ADR-865): a retired Program takes no new Chapters.
  if (!channel.is_active) throw new ProgramRefusal(NOT_TAKING_CHAPTERS)
  if (!channel.template_id) {
    throw new ProgramRefusal('This Channel does not run a Program yet, so there is no Chapter blueprint to start from.')
  }

  // No enrollment switch (ADR-2041): a live Program always takes new Chapters. Pause (is_active
  // above) is the only "not now".

  // Keyed starts stamp the requested Channel on insert and repair its join without
  // replacing the Host's other Channels. Never replay a paused or retired Program.
  if (input.attemptKey) {
    return remixTemplate({
      templateId: channel.template_id, profileId: input.profileId,
      chapter: { channelId: channel.id, key: input.attemptKey },
    })
  }
  const draft = await remixTemplate({ templateId: channel.template_id, profileId: input.profileId })

  // The stamp that makes the draft a Chapter: publish leaves it in the channel. The Program's
  // Channel goes FIRST, so it is the Chapter's primary (LIVE-666).
  const current = (await getCircleChannelIds(draft.circleId)) ?? []
  await writeCircleChannels(admin, draft.circleId, withChannelFirst(current, input.channelId), current)

  return { circleId: draft.circleId, slug: draft.slug }
}

/** Verify a channel is a Program (any owner), or throw. The STAFF twin of
 *  requireSpaceProgram (ADR-870): the action layer proves the caller holds
 *  channel.manage (staff, ADR-274) before calling, so ownership is not the
 *  gate — being a Program is. The Space path below is untouched. */
async function requireStaffProgram(
  admin: SupabaseClient,
  channelId: string,
): Promise<{ id: string; templateId: string; ownerSpaceId: string | null; isActive: boolean }> {
  const { data } = await admin
    .from('topical_channels')
    .select('id, owner_space_id, template_id, is_active')
    .eq('id', channelId)
    .maybeSingle()
  const row = data as { id: string; owner_space_id: string | null; template_id: string | null; is_active: boolean } | null
  if (!row || !isProgram(row)) throw new Error('That Channel does not run a Program.')
  return {
    id: String(row.id),
    templateId: String(row.template_id),
    ownerSpaceId: row.owner_space_id == null ? null : String(row.owner_space_id),
    isActive: row.is_active !== false,
  }
}

/** Verify a channel is a Program THIS Space runs, or throw. Every phase-2
 *  editor operation funnels through this: the action layer proves the caller
 *  manages the Space (ADR-274), and this proves the Space owns the Program. */
async function requireSpaceProgram(
  admin: SupabaseClient,
  spaceId: string,
  channelId: string,
): Promise<{ id: string; templateId: string; isActive: boolean }> {
  const { data } = await admin
    .from('topical_channels')
    .select('id, owner_space_id, template_id, is_active')
    .eq('id', channelId)
    .maybeSingle()
  const row = data as { id: string; owner_space_id: string | null; template_id: string | null; is_active: boolean } | null
  if (!row || !isProgram(row)) throw new Error('That Channel does not run a Program.')
  if (row.owner_space_id !== spaceId) {
    throw new Error('That Program belongs to a different Space.')
  }
  return { id: String(row.id), templateId: String(row.template_id), isActive: row.is_active !== false }
}

/** Load a Space's own live circle and snapshot its content into the blueprint
 *  field shape (circle_templates content columns). Shared by createSpaceProgram
 *  and refreshProgramBlueprint so the ownership + non-draft checks and the
 *  snapshot shape can never drift apart. Throws on a missing, foreign, or
 *  draft circle; display copy (name/one_liner/card/identity) is NOT included
 *  here, since it belongs to the Program, not the snapshot. */
async function snapshotCircleForBlueprint(
  admin: SupabaseClient,
  spaceId: string,
  sourceCircleId: string,
): Promise<Record<string, unknown>> {
  // The source must be this Space's own, live circle. A draft has not proven
  // anything yet; a circle from another Space is simply not theirs to franchise.
  const circle = await loadCircleForSnapshot(admin, sourceCircleId)
  if (!circle) throw new Error('That Circle is not available.')
  if (circle.space_id !== spaceId) {
    throw new Error('Pick a Circle this Space runs. That one belongs to a different Space.')
  }
  if (circle.status === 'draft') {
    throw new Error('Publish the Circle first. A draft cannot anchor a Program.')
  }
  return snapshotContent(admin, circle)
}

/** The STAFF twin (ADR-870): snapshot ANY live, real circle — no Space fence,
 *  because staff attach blueprints to platform-curated channels. Still refuses
 *  drafts/archives: a Program blueprint snapshots something that
 *  actually runs. Shares loadCircleForSnapshot + snapshotContent with the Space
 *  path so the checks and the snapshot shape can never drift. */
async function snapshotAnyLiveCircleForBlueprint(
  admin: SupabaseClient,
  sourceCircleId: string,
): Promise<Record<string, unknown>> {
  const circle = await loadCircleForSnapshot(admin, sourceCircleId)
  if (!circle) throw new Error('That Circle is not available.')
  if (circle.status === 'draft') {
    throw new Error('Publish the Circle first. A draft cannot anchor a Program.')
  }
  if (circle.status === 'archived') {
    throw new Error('That Circle is archived. Pick one that is still running.')
  }
  return snapshotContent(admin, circle)
}

interface SnapshotSourceCircle {
  id: string
  space_id: string | null
  status: string
  about: string | null
  primary_pillar: string | null
}

async function loadCircleForSnapshot(
  admin: SupabaseClient,
  sourceCircleId: string,
): Promise<SnapshotSourceCircle | null> {
  const { data } = await admin
    .from('circles')
    .select('id, space_id, status, about, primary_pillar')
    .eq('id', sourceCircleId)
    .maybeSingle()
  return (data as SnapshotSourceCircle | null) ?? null
}

/** The content half of the snapshot, shared by both gates above. The rich
 *  content lives on the 1:1 circle_profiles row when the circle came through
 *  the builder; sane empty-json fallbacks otherwise. Display copy
 *  (name/one_liner/card/identity) is NOT included: it belongs to the Program. */
async function snapshotContent(
  admin: SupabaseClient,
  circle: SnapshotSourceCircle,
): Promise<Record<string, unknown>> {
  const { data: profileData } = await admin
    .from('circle_profiles')
    .select('meetup, gathering, agreements, pillars_inside, format, size_label, thread, remix_options')
    .eq('circle_id', circle.id)
    .maybeSingle()
  const profile = (profileData ?? {}) as Record<string, unknown>

  return {
    about: circle.about ?? null,
    primary_pillar: circle.primary_pillar ?? 'mind',
    pillars_inside: profile.pillars_inside ?? {},
    meetup: profile.meetup ?? {},
    gathering: profile.gathering ?? {},
    thread: profile.thread ?? null,
    format: profile.format ?? null,
    size_label: profile.size_label ?? null,
    agreements: profile.agreements ?? [],
    remix_options: profile.remix_options ?? [],
  }
}

/** Create a Space-run Program: snapshot the Space's flagship circle into a
 *  Space-owned blueprint (circle_templates.owner_space_id = spaceId), create
 *  the Program channel (owner_space_id + template_id set), and stamp the
 *  source circle into the channel as its first Chapter.
 *
 *  AUTHZ IS THE CALLER'S JOB: the action layer verifies space manage access
 *  before calling, same as remix. */
export async function createSpaceProgram(input: {
  spaceId: string
  profileId: string
  name: string
  oneLiner: string
  sourceCircleId: string
  category?: string // one of the existing topical_channels categories; default 'business-support'
  /** The Space Plan this Program is being produced from (PROG-CAL9). AUTHORIZED BY THE CALLER
   *  (createSpaceProgramAction resolves it through getSpacePlan against the same spaceId), never
   *  here: this layer runs on the service role and trusts its caller for authz, as its header says.
   *  Goes on the INSERT, not in a follow-up write, so a Program either exists carrying its Plan or
   *  does not exist, the same shape lib/journey-plans.ts createPlan settled for the Journey half. */
  spacePlanId?: string | null
}): Promise<{ channelId: string; channelSlug: string; templateId: string }> {
  const admin = db()

  // ONE Program per Space (review fix, ADR-865). The DB backs this with a
  // unique partial index on topical_channels(owner_space_id), so a double
  // submit cannot mint two public channels; this pre-check just gives the
  // second click a sentence instead of a constraint error.
  // A pre-check that could not be read is not "no Program": stop, so the caller reports a
  // failure and nothing is created on a guess (round 5).
  const existing = await readSpacePrograms(input.spaceId)
  if (!existing.ok) throw new Error('Could not check whether this Space already runs a Program. Try again.')
  if (existing.programs.length > 0) {
    throw new Error('This Space already runs a Program. Edit the one you have instead.')
  }

  // Ownership + non-draft checks and the content snapshot, shared with
  // refreshProgramBlueprint so the two paths can never drift.
  const snapshot = await snapshotCircleForBlueprint(admin, input.spaceId, input.sourceCircleId)

  // 1. The blueprint: a Space-owned circle_templates row. owner_space_id keeps
  //    it out of the global Starter Circles catalog (the list reads filter
  //    owner_space_id IS NULL); remix still loads it through getTemplateById.
  //    The card copy fields ride the one-liner; updateSpaceProgram (ADR-869)
  //    keeps them in step with the Channel's display copy after creation.
  const templateSlug = await uniqueSlugIn(admin, 'circle_templates', input.name, 'program')
  const { data: templateRow, error: templateError } = await admin
    .from('circle_templates')
    .insert({
      slug: templateSlug,
      name: input.name,
      one_liner: input.oneLiner,
      identity: input.oneLiner,
      audience: '',
      card: input.oneLiner,
      ...snapshot,
      callouts: [],
      owner_space_id: input.spaceId,
      is_active: true,
      // The blueprint discriminator (ADR-870, migration 20270113000000): a
      // Program blueprint is never a Starter. Space rows were already fenced by
      // the owner filter; the flag keeps the meaning uniform across owners.
      program_only: true,
      display_order: 1000, // well past the staff catalog; never surfaces there anyway
    })
    .select('id')
    .single()
  if (templateError || !templateRow) {
    throw new Error(templateError?.message ?? 'Could not save the Program blueprint.')
  }
  const templateId = String((templateRow as { id: string }).id)

  // 2. The Program channel itself: blueprint + owner make it a Program.
  const channelSlug = await uniqueSlugIn(admin, 'topical_channels', input.name, 'program')
  const { data: channelRow, error: channelError } = await admin
    .from('topical_channels')
    .insert({
      name: input.name,
      slug: channelSlug,
      description: input.oneLiner,
      category: input.category ?? 'business-support',
      owner_space_id: input.spaceId,
      template_id: templateId,
      is_active: true,
      display_order: 1000,
      ...(input.spacePlanId ? { space_plan_id: input.spacePlanId } : {}),
    })
    .select('id, slug')
    .single()
  if (channelError || !channelRow) {
    // No transaction spans the two inserts, so a channel failure would strand
    // an is_active Space blueprint. Best-effort cleanup keeps nothing public.
    await admin.from('circle_templates').delete().eq('id', templateId)
    throw new Error(channelError?.message ?? 'Could not create the Program.')
  }
  const channel = channelRow as { id: string; slug: string }

  // 3. The flagship becomes Chapter one: the Program's Channel is its primary, and it keeps up to
  //    two of the Channels it already carried behind it (LIVE-666).
  const flagshipChannels = (await getCircleChannelIds(input.sourceCircleId)) ?? []
  await writeCircleChannels(admin, input.sourceCircleId, withChannelFirst(flagshipChannels, channel.id), flagshipChannels)

  return { channelId: String(channel.id), channelSlug: String(channel.slug), templateId }
}

// The host guide is an editor-only note, copied with the template when a host starts a Chapter.
// Keep other notes (including a cloned Starter's launch kit) intact.
function isHostGuide(note: unknown): note is { anchor: 'rhythm'; title: 'Host guide'; body: string } {
  if (!note || typeof note !== 'object') return false
  const row = note as Record<string, unknown>
  return row.anchor === 'rhythm' && row.title === 'Host guide' && typeof row.body === 'string'
}

async function readProgramNotes(admin: SupabaseClient, spaceId: string, templateId: string) {
  const { data, error } = await admin.from('circle_templates').select('callouts')
    .eq('id', templateId).eq('owner_space_id', spaceId).maybeSingle()
  if (error || !data || (data.callouts != null && !Array.isArray(data.callouts))) {
    throw new Error('Could not load this Program guide.')
  }
  return (data.callouts ?? []) as unknown[]
}

export async function readProgramGuide(spaceId: string, templateId: string): Promise<string | null> {
  try {
    return (await readProgramNotes(db(), spaceId, templateId)).find(isHostGuide)?.body ?? ''
  } catch {
    return null
  }
}

/** Edit a Space's Program display copy (ADR-869): name, one liner, cover.
 *  Patches the Channel row AND keeps the blueprint's display copy in step
 *  (circle_templates name/one_liner/card/identity ride the same patch), so the
 *  Channel page and the Chapter-start flow never tell two different stories.
 *
 *  The channel slug NEVER changes here: renaming a Program keeps its
 *  /channels/<slug> address, so every shared link keeps working.
 *
 *  AUTHZ IS THE CALLER'S JOB for the Space side (action layer, ADR-274);
 *  channel ownership is verified HERE against the DB. */
export async function updateSpaceProgram(input: {
  spaceId: string
  profileId: string
  channelId: string
  patch: ProgramCopyPatch
  hostGuide?: string
}): Promise<void> {
  const admin = db()
  const program = await requireSpaceProgram(admin, input.spaceId, input.channelId)
  let notes: unknown[] | undefined
  if (input.hostGuide !== undefined) {
    if (input.hostGuide.length > 4000) throw new Error('The guide is too long.')
    const current = await readProgramNotes(admin, input.spaceId, program.templateId)
    notes = current.filter(note => !isHostGuide(note))
    const body = input.hostGuide.trim()
    if (body) notes.push({ anchor: 'rhythm', title: 'Host guide', body })
  }
  await applyProgramCopyPatch(admin, input.channelId, program.templateId, input.patch, notes)
}

interface ProgramCopyPatch {
  name?: string
  oneLiner?: string
  coverImage?: string | null
}

/** The one copy-patch body (shared by the Space and staff editors, ADR-870):
 *  patches the Channel row AND keeps the blueprint's display copy in step, and
 *  NEVER touches the channel slug (shared links keep working). */
async function applyProgramCopyPatch(
  admin: SupabaseClient,
  channelId: string,
  templateId: string,
  patch: ProgramCopyPatch,
  notes?: unknown[],
): Promise<void> {
  const channelPatch: Record<string, unknown> = {}
  const blueprintPatch: Record<string, unknown> = {}
  if (notes) blueprintPatch.callouts = notes
  if (patch.name !== undefined) {
    channelPatch.name = patch.name
    blueprintPatch.name = patch.name
  }
  if (patch.oneLiner !== undefined) {
    channelPatch.description = patch.oneLiner
    // The blueprint's card copy fields ride the one-liner (same as create).
    blueprintPatch.one_liner = patch.oneLiner
    blueprintPatch.card = patch.oneLiner
    blueprintPatch.identity = patch.oneLiner
  }
  if (patch.coverImage !== undefined) channelPatch.cover_image = patch.coverImage
  if (Object.keys(channelPatch).length === 0) return

  const { error: channelError } = await admin
    .from('topical_channels')
    .update(channelPatch)
    .eq('id', channelId)
  if (channelError) throw new Error(channelError.message)

  if (Object.keys(blueprintPatch).length > 0) {
    const { error: blueprintError } = await admin
      .from('circle_templates')
      .update(blueprintPatch)
      .eq('id', templateId)
    if (blueprintError) throw new Error(blueprintError.message)
  }
}

/** Pause or resume a Space's Program (ADR-869): flips topical_channels.is_active,
 *  the same retire switch startChapter already respects (ADR-865). While paused,
 *  the Channel page 404s and no new Chapters can start; existing Chapters and
 *  their members are untouched, and resuming brings the page straight back. */
export async function setProgramPaused(input: {
  spaceId: string
  profileId: string
  channelId: string
  paused: boolean
}): Promise<void> {
  const admin = db()
  await requireSpaceProgram(admin, input.spaceId, input.channelId)
  const { error } = await admin
    .from('topical_channels')
    .update({ is_active: !input.paused })
    .eq('id', input.channelId)
  if (error) throw new Error(error.message)
}

/** Re-snapshot a Program's blueprint from one of the Space's live circles
 *  (ADR-869). Same ownership + non-draft checks as createSpaceProgram, via the
 *  shared snapshotCircleForBlueprint helper. The blueprint row is rewritten in
 *  place; display copy (name/one_liner/card/identity) stays as-is, since that
 *  is updateSpaceProgram's job.
 *
 *  Existing Chapters are untouched: a Chapter is a real circle that already
 *  copied the old snapshot at remix time, so a blueprint change affects only
 *  FUTURE Chapters. */
export async function refreshProgramBlueprint(input: {
  spaceId: string
  profileId: string
  channelId: string
  sourceCircleId: string
}): Promise<void> {
  const admin = db()
  const program = await requireSpaceProgram(admin, input.spaceId, input.channelId)
  const snapshot = await snapshotCircleForBlueprint(admin, input.spaceId, input.sourceCircleId)
  const { error } = await admin
    .from('circle_templates')
    .update(snapshot)
    .eq('id', program.templateId)
  if (error) throw new Error(error.message)
}

// ─── The STAFF Program lifecycle (ADR-870) ────────────────────────────────────
// Staff can make ANY channel a Program — including a Frequency-run one with no
// owner Space (owner_space_id NULL), which the Space path can never reach.
// AUTHZ IS THE CALLER'S JOB: the /channels/[id]/manage action layer verifies
// channel.manage (staff, ADR-274) before calling any of these. The Space path
// above is deliberately untouched.

/** How a staff attach sources its blueprint: snapshot a live circle, or clone a
 *  Starter template (the original stays in the catalog untouched). */
export type BlueprintSource =
  | { kind: 'circle'; circleId: string }
  | { kind: 'starter'; templateId: string }

/** Attach a Chapter blueprint to a channel, making it a Program (ADR-870).
 *
 *  Refuses a channel that already runs one. The blueprint row inherits the
 *  channel's owner_space_id (NULL for a Frequency-run channel) and is stamped
 *  `program_only` (migration 20270113000000) so a NULL-owner blueprint can
 *  never leak into the Starter Circles catalog, whose list reads filter
 *  owner IS NULL. is_active stays true — Remix needs it live to start
 *  Chapters. Display copy rides the CHANNEL's name + description, same as the
 *  Space path: the blueprint tells the Channel's story, not its source's. */
export async function attachProgramBlueprint(input: {
  channelId: string
  profileId: string
  source: BlueprintSource
}): Promise<{ templateId: string }> {
  const admin = db()

  const { data } = await admin
    .from('topical_channels')
    .select('id, name, description, owner_space_id, template_id')
    .eq('id', input.channelId)
    .maybeSingle()
  const channel = data as
    | { id: string; name: string; description: string | null; owner_space_id: string | null; template_id: string | null }
    | null
  if (!channel) throw new Error('That Channel is not available.')
  if (isProgram(channel)) throw new Error('This Channel already runs a Program.')

  // The content columns, by source.
  let content: Record<string, unknown>
  let fallbackOneLiner = ''
  if (input.source.kind === 'circle') {
    // Snapshot ANY live, real circle (no Space fence — the staff twin).
    content = {
      ...(await snapshotAnyLiveCircleForBlueprint(admin, input.source.circleId)),
      callouts: [],
    }
  } else {
    // CLONE the Starter's content into a new program_only row. The original is
    // never referenced or mutated: it must keep living in the catalog, and a
    // Program must own its blueprint outright (detach retires the copy only).
    const { data: tplData } = await admin
      .from('circle_templates')
      .select(
        'id, name, one_liner, identity, audience, card, about, primary_pillar, pillars_inside, meetup, gathering, thread, format, size_label, agreements, remix_options, callouts, image_url, recommended_journey_pillar, owner_space_id, program_only, is_active',
      )
      .eq('id', input.source.templateId)
      .maybeSingle()
    const tpl = tplData as Record<string, unknown> | null
    if (!tpl) throw new Error('That Starter Circle is not available.')
    // Only a real catalog Starter clones: never another Program's blueprint
    // (owned or program_only) and never a retired row.
    if (tpl.owner_space_id != null || tpl.program_only === true || tpl.is_active === false) {
      throw new Error('Pick a Starter Circle from the catalog.')
    }
    fallbackOneLiner = String(tpl.one_liner ?? '')
    content = {
      about: tpl.about ?? null,
      primary_pillar: tpl.primary_pillar ?? 'mind',
      pillars_inside: tpl.pillars_inside ?? {},
      meetup: tpl.meetup ?? {},
      gathering: tpl.gathering ?? {},
      thread: tpl.thread ?? null,
      format: tpl.format ?? null,
      size_label: tpl.size_label ?? null,
      agreements: tpl.agreements ?? [],
      remix_options: tpl.remix_options ?? [],
      callouts: tpl.callouts ?? [],
      image_url: tpl.image_url ?? null,
      recommended_journey_pillar: tpl.recommended_journey_pillar ?? null,
    }
  }

  const oneLiner = (channel.description ?? '').trim() || fallbackOneLiner
  const templateSlug = await uniqueSlugIn(admin, 'circle_templates', channel.name, 'program')
  const { data: templateRow, error: templateError } = await admin
    .from('circle_templates')
    .insert({
      slug: templateSlug,
      name: channel.name,
      one_liner: oneLiner,
      identity: oneLiner,
      audience: '',
      card: oneLiner,
      ...content,
      owner_space_id: channel.owner_space_id,
      is_active: true,
      program_only: true,
      display_order: 1000,
    })
    .select('id')
    .single()
  if (templateError || !templateRow) {
    throw new Error(templateError?.message ?? 'Could not save the Program blueprint.')
  }
  const templateId = String((templateRow as { id: string }).id)

  // The stamp that makes the channel a Program.
  const { error: stampError } = await admin
    .from('topical_channels')
    .update({ template_id: templateId })
    .eq('id', input.channelId)
  if (stampError) {
    // No transaction spans the insert + stamp; never strand a live blueprint.
    await admin.from('circle_templates').delete().eq('id', templateId)
    throw new Error(stampError.message)
  }

  return { templateId }
}

/** Detach a channel's blueprint (ADR-870): clears template_id and soft-retires
 *  the blueprint row (is_active false; program_only keeps it fenced from the
 *  catalog forever). The channel goes back to a plain focus area — its circles,
 *  members, and room are untouched, and existing Chapters keep everything (a
 *  Chapter is a real circle that copied the snapshot at remix time). */
export async function detachProgramBlueprint(input: {
  channelId: string
  profileId: string
}): Promise<void> {
  const admin = db()
  const program = await requireStaffProgram(admin, input.channelId)

  const { error: channelError } = await admin
    .from('topical_channels')
    .update({ template_id: null })
    .eq('id', input.channelId)
  if (channelError) throw new Error(channelError.message)

  const { error: blueprintError } = await admin
    .from('circle_templates')
    .update({ is_active: false })
    .eq('id', program.templateId)
  if (blueprintError) throw new Error(blueprintError.message)
}

/** The staff twin of updateSpaceProgram (ADR-869 → ADR-870): same copy-patch
 *  body (channel + blueprint together, slug never moves), gated by being a
 *  Program instead of Space ownership. */
export async function updateProgramForStaff(input: {
  channelId: string
  profileId: string
  patch: ProgramCopyPatch
}): Promise<void> {
  const admin = db()
  const program = await requireStaffProgram(admin, input.channelId)
  await applyProgramCopyPatch(admin, input.channelId, program.templateId, input.patch)
}

/** The staff twin of setProgramPaused: flips the SAME is_active retire switch
 *  startChapter respects (ADR-865), on any Program. */
export async function setProgramPausedForStaff(input: {
  channelId: string
  profileId: string
  paused: boolean
}): Promise<void> {
  const admin = db()
  await requireStaffProgram(admin, input.channelId)
  const { error } = await admin
    .from('topical_channels')
    .update({ is_active: !input.paused })
    .eq('id', input.channelId)
  if (error) throw new Error(error.message)
}

/** The staff twin of refreshProgramBlueprint: re-snapshot from ANY live, real
 *  circle. Display copy stays as-is (updateProgramForStaff's job); existing
 *  Chapters are untouched (they copied the old snapshot at remix time). */
export async function refreshProgramBlueprintForStaff(input: {
  channelId: string
  profileId: string
  sourceCircleId: string
}): Promise<void> {
  const admin = db()
  const program = await requireStaffProgram(admin, input.channelId)
  const snapshot = await snapshotAnyLiveCircleForBlueprint(admin, input.sourceCircleId)
  const { error } = await admin
    .from('circle_templates')
    .update(snapshot)
    .eq('id', program.templateId)
  if (error) throw new Error(error.message)
}

// ─── CIRCLE ↔ CHANNEL ↔ SPACE assignments (ADR-871) ──────────────────────────
// The three connective writes the founder asked for: a circle declares its
// Channel, staff curate a channel's circles from the Manage hub, and staff
// assign or clear a channel's owner Space. AUTHZ IS THE CALLER'S JOB, same as
// everything above: the circle-settings action gates on circle.editSettings,
// the Manage hub actions on channel.manage (ADR-274).

// ── The Channels a Circle carries (LIVE-666, ADR-1679) ───────────────────────
//
// A Circle carries one to three Channels: rows in `circle_channels` at position 1, 2 and 3, with
// position 1 mirrored onto `circles.topical_channel_id` (the primary the feed still reads). Every
// write below goes through `writeCircleChannels` (lib/circles/channel-carriers.ts), which is the only
// place the two are kept equal.

const PAUSED_CHANNEL = 'This Channel is paused and not taking new Circles right now.'

/** Every Channel a Circle carries, primary first. Null when the Circle does not exist. */
export async function getCircleChannelIds(circleId: string): Promise<string[] | null> {
  return readCircleChannelIds(db(), circleId)
}

/**
 * Set the one to three Channels a Circle practices in (ADR-871, LIVE-666), primary first. An empty
 * list clears the Circle back to no Channel. Refuses more than three, a missing Circle, a missing
 * Channel, and a paused Channel the Circle does not ALREADY carry: is_active is the retire switch
 * startChapter honors (ADR-865), so a paused Program takes no new Circles by any road, while a
 * Circle already in it keeps it when the Host edits its other Channels. Returns the stored list.
 */
export async function setCircleChannels(input: {
  circleId: string
  channelIds: readonly unknown[]
}): Promise<string[]> {
  const checked = normalizeCircleChannelIds(input.channelIds)
  if ('problem' in checked) throw new Error(checked.problem)
  const ids = checked.ids

  const current = await getCircleChannelIds(input.circleId)
  if (!current) throw new Error('That Circle is not available.')

  const admin = db()
  if (ids.length > 0) {
    const { data } = await admin.from('topical_channels').select('id, is_active').in('id', ids)
    const found = new Map(((data ?? []) as { id: string; is_active: boolean }[]).map((c) => [c.id, c]))
    for (const id of ids) {
      const channel = found.get(id)
      if (!channel) throw new Error('That Channel is not available.')
      if (channel.is_active === false && !current.includes(id)) throw new Error(PAUSED_CHANNEL)
    }
  }

  await writeCircleChannels(admin, input.circleId, ids, current)
  return ids
}

/** Add a Circle to one more Channel (the Channel Manage hub's add). A Channel it already carries is
 *  a no-op; a Circle that already carries three is refused rather than losing one. */
export async function addCircleToChannel(input: { circleId: string; channelId: string }): Promise<void> {
  const current = await getCircleChannelIds(input.circleId)
  if (!current) throw new Error('That Circle is not available.')
  const next = withChannelAdded(current, input.channelId)
  if ('problem' in next) throw new Error(next.problem)
  if (next.ids.length === current.length) return
  await setCircleChannels({ circleId: input.circleId, channelIds: next.ids })
}

/** Take a circle out of a channel (the Manage hub's remove). Verifies the
 *  circle actually CARRIES this channel first, so a stale form can never detach
 *  a circle from somewhere else. When it was the primary, the next Channel moves
 *  up (LIVE-666). The circle keeps its host, members, and events; it just stops
 *  practicing here. */
export async function removeCircleFromChannel(input: {
  circleId: string
  channelId: string
}): Promise<void> {
  const current = await getCircleChannelIds(input.circleId)
  if (!current) throw new Error('That Circle is not available.')
  if (!current.includes(input.channelId)) {
    throw new Error('That Circle is not in this Channel.')
  }
  await writeCircleChannels(db(), input.circleId, withoutChannel(current, input.channelId), current)
}

/** Assign a channel's owner Space, or clear it back to Frequency-run
 *  (`spaceId` null). ONE owned channel per Space, full stop: the unique partial
 *  index on topical_channels(owner_space_id) (migration 20270112000000) rejects
 *  ANY second owned channel, Program or not — the pre-check here turns that
 *  constraint into a sentence. When the channel runs a Program, the blueprint's
 *  owner_space_id is re-stamped to match: the ADR-865 catalog fence reads it,
 *  and a stale owner would leave the fence telling the wrong story.
 *  program_only is never touched — a Program blueprint is never a Starter,
 *  whoever owns it. */
export async function setChannelOwnerSpace(input: {
  channelId: string
  profileId: string
  spaceId: string | null
}): Promise<void> {
  const admin = db()

  const { data } = await admin
    .from('topical_channels')
    .select('id, owner_space_id, template_id')
    .eq('id', input.channelId)
    .maybeSingle()
  const channel = data as
    | { id: string; owner_space_id: string | null; template_id: string | null }
    | null
  if (!channel) throw new Error('That Channel is not available.')

  if (input.spaceId) {
    // The owner must be a real business or nonprofit Space; the root Space IS
    // Frequency, and Frequency-run is spelled NULL, never the root id.
    const { data: spaceData } = await admin
      .from('spaces')
      .select('id, type')
      .eq('id', input.spaceId)
      .maybeSingle()
    const space = spaceData as { id: string; type: string } | null
    if (!space || space.type === 'root') throw new Error('That Space is not available.')

    // One owned channel per Space. Filter in JS (not .neq) so re-assigning the
    // same owner to the same channel stays a no-op success.
    const { data: ownedData } = await admin
      .from('topical_channels')
      .select('id')
      .eq('owner_space_id', input.spaceId)
    const owned = ((ownedData ?? []) as { id: string }[]).filter((r) => r.id !== input.channelId)
    if (owned.length > 0) {
      throw new Error(
        'That Space already owns a Channel. A Space can own one Channel, so clear that one first.',
      )
    }
  }

  const { error } = await admin
    .from('topical_channels')
    .update({ owner_space_id: input.spaceId })
    .eq('id', input.channelId)
  if (error) throw new Error(error.message)

  if (channel.template_id) {
    const { error: blueprintError } = await admin
      .from('circle_templates')
      .update({ owner_space_id: input.spaceId })
      .eq('id', channel.template_id)
    if (blueprintError) throw new Error(blueprintError.message)
  }
}
