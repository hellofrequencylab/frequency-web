import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// PROGRAMS ON CHANNELS (ADR-864). Locked here:
//   1. isProgram: the discriminator is template_id, nothing else.
//   2. rankChaptersNear: pure Haversine fill + nearest-first sort; coordless
//      chapters keep distanceKm null and sort last in their incoming order.
//   3. startChapter: a channel without a blueprint is refused with member-facing
//      copy; on success the Remix draft is stamped topical_channel_id so it
//      lands in the Program channel when published.
//   4. createSpaceProgram: a circle from another Space (or a draft) is refused
//      before anything is written; success writes a Space-owned blueprint, a
//      Program channel pointing at it, and stamps the flagship as Chapter one.
//   5. SOURCE-SHAPE catalog guard: the two circle_templates LIST reads filter
//      owner_space_id IS NULL (exactly two .is calls), so a Program blueprint
//      can never surface in the global Starter Circles rail.
//   6. The ADR-869 editor operations: updateSpaceProgram patches channel +
//      blueprint copy together (slug untouched) and refuses a foreign Program;
//      setProgramPaused flips is_active only for the owner; and
//      refreshProgramBlueprint rewrites the blueprint from an owned live
//      circle, refusing drafts and foreign circles, touching no Chapter.
//   7. The STAFF Program lifecycle (ADR-870): attachProgramBlueprint refuses a
//      channel already running a Program, snapshots any live real circle or
//      CLONES a Starter (the original never moves, and the program_only clone
//      never reaches the catalog list reads); detachProgramBlueprint clears
//      template_id and soft-retires the blueprint; the staff editor twins work
//      on a Frequency-run (NULL-owner) Program the Space path can never reach.
//   8. The assignment flows (ADR-871, LIVE-666): setCircleChannels stores one
//      to three Channels primary first, refuses a fourth and a paused channel
//      the circle does not already carry, and clears on an empty list;
//      a circle with three is found under each (listChapters reads position 2
//      and 3); removeCircleFromChannel only detaches a circle that CARRIES the
//      channel and moves the next one up to primary;
//      setChannelOwnerSpace enforces one owned channel per Space (the DB's
//      unique partial index, pre-checked into a sentence), re-stamps a
//      Program blueprint's owner to match (the ADR-865 catalog fence), leaves
//      program_only alone, and clears both back to NULL (Frequency-run).

const SPACE = 'aaaaaaaa-0000-4000-a000-000000space1'
const OTHER_SPACE = 'bbbbbbbb-0000-4000-a000-00000space2'
const PROFILE = '99999999-0000-4000-a000-00000member1'
const TEMPLATE = 'cccccccc-0000-4000-a000-000template1'
const PROGRAM_CHANNEL = '11111111-1111-4111-8111-111111111111'
const PLAIN_CHANNEL = '22222222-2222-4222-8222-222222222222'
const FLAGSHIP = 'dddddddd-0000-4000-a000-0000circle-1'

// ── One tiny fake PostgREST (the tier-circle.test.ts pattern): in-memory tables,
//    recorded inserts/updates, insert().select().single() returns generated ids. ──
type Row = Record<string, unknown>
const state = {
  channels: [] as Row[], // topical_channels
  circles: [] as Row[],
  templates: [] as Row[], // circle_templates
  circleProfiles: [] as Row[], // circle_profiles
  spaces: [] as Row[],
  circleChannels: [] as Row[], // circle_channels (LIVE-666)
  inserts: [] as Array<{ table: string; row: Row }>,
  updates: [] as Array<{ table: string; patch: Row }>,
  deletes: [] as Array<{ table: string }>,
  failNextInsert: null as string | null, // table name whose next insert errors
  seq: 0,
}

function rowsOf(table: string): Row[] {
  if (table === 'topical_channels') return state.channels
  if (table === 'circles') return state.circles
  if (table === 'circle_templates') return state.templates
  if (table === 'circle_profiles') return state.circleProfiles
  if (table === 'spaces') return state.spaces
  if (table === 'circle_channels') return state.circleChannels
  // No Program listing or enrollment table is read any more (ADR-2041): a read of one throws below.
  throw new Error(`unexpected table ${table}`)
}

function builder(table: string) {
  const filters: Array<(r: Row) => boolean> = []
  let pendingInsert: Row[] | null = null
  let pendingUpdate: Row | null = null
  let pendingDelete = false
  let orderBy: { col: string; asc: boolean } | null = null
  const matching = () => {
    let rows = rowsOf(table).filter((r) => filters.every((f) => f(r)))
    if (orderBy) {
      const { col, asc } = orderBy
      rows = [...rows].sort((a, b) => ((a[col] as number) - (b[col] as number)) * (asc ? 1 : -1))
    }
    return rows
  }
  async function exec(): Promise<{ data: Row[] | null; error: { message: string } | null }> {
    if (pendingInsert) {
      if (state.failNextInsert === table) {
        state.failNextInsert = null
        pendingInsert = null
        return { data: null, error: { message: `${table} insert failed (injected)` } }
      }
      // circle_channels holds the migration's constraints (20270345011400): position 1..3, one row
      // per (circle, position), one per (circle, channel). A violating batch writes nothing.
      if (table === 'circle_channels') {
        const batch = pendingInsert
        const all = [...state.circleChannels, ...batch]
        const key = (r: Row, k: string) => `${String(r.circle_id)}:${String(r[k])}`
        const bad =
          batch.some((r) => typeof r.position !== 'number' || r.position < 1 || r.position > 3) ||
          new Set(all.map((r) => key(r, 'position'))).size !== all.length ||
          new Set(all.map((r) => key(r, 'topical_channel_id'))).size !== all.length
        if (bad) {
          pendingInsert = null
          return { data: null, error: { message: 'circle_channels constraint violated' } }
        }
      }
      const inserted = pendingInsert.map((r) => (table === 'circle_channels' ? { ...r } : { id: `${table}-${(state.seq += 1)}`, ...r }))
      pendingInsert = null
      for (const row of inserted) {
        state.inserts.push({ table, row })
        rowsOf(table).push(row)
      }
      return { data: inserted, error: null }
    }
    if (pendingDelete) {
      pendingDelete = false
      const doomed = matching()
      const keep = rowsOf(table).filter((r) => !doomed.includes(r))
      rowsOf(table).length = 0
      rowsOf(table).push(...keep)
      state.deletes.push({ table })
      return { data: doomed, error: null }
    }
    if (pendingUpdate) {
      const patch = pendingUpdate
      pendingUpdate = null
      const rows = matching()
      for (const r of rows) Object.assign(r, patch)
      state.updates.push({ table, patch })
      return { data: rows, error: null }
    }
    return { data: matching(), error: null }
  }
  const api = {
    select: () => api,
    eq(col: string, val: unknown) {
      filters.push((r) => r[col] === val)
      return api
    },
    is(col: string, val: unknown) {
      filters.push((r) => (val === null ? r[col] == null : r[col] === val))
      return api
    },
    in(col: string, vals: unknown[]) {
      filters.push((r) => vals.includes(r[col]))
      return api
    },
    gt(col: string, val: number) {
      filters.push((r) => typeof r[col] === 'number' && (r[col] as number) > val)
      return api
    },
    // The two PostgREST `or` terms the readers build (anyChannelFilter): `col.eq.v` and `col.in.(a,b)`.
    or(expr: string) {
      const terms = expr.match(/[a-z_]+\.(?:eq\.[^,]+|in\.\([^)]*\))/g) ?? []
      const tests = terms.map((t) => {
        const [col, op, ...rest] = t.split('.')
        const val = rest.join('.')
        if (op === 'eq') return (r: Row) => r[col] === val
        const list = val.slice(1, -1).split(',').filter(Boolean)
        return (r: Row) => list.includes(String(r[col]))
      })
      filters.push((r) => tests.some((f) => f(r)))
      return api
    },
    order(col: string, opts?: { ascending?: boolean }) {
      orderBy = { col, asc: opts?.ascending !== false }
      return api
    },
    limit: () => api,
    insert(rows: Row | Row[]) {
      pendingInsert = Array.isArray(rows) ? rows : [rows]
      return api
    },
    update(patch: Row) {
      pendingUpdate = patch
      return api
    },
    delete() {
      pendingDelete = true
      return api
    },
    async maybeSingle() {
      const { data } = await exec()
      return { data: data?.[0] ?? null, error: null }
    },
    async single() {
      const { data, error } = await exec()
      if (error) return { data: null, error }
      const row = data?.[0] ?? null
      return { data: row, error: row ? null : { message: 'no rows' } }
    },
    then<T>(resolve: (r: { data: Row[] | null; error: { message: string } | null }) => T): Promise<T> {
      return exec().then(resolve)
    },
  }
  return api
}

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: (t: string) => builder(t) }),
}))

const { remixMock } = vi.hoisted(() => ({ remixMock: vi.fn() }))
vi.mock('@/lib/circles/remix', () => ({ remixTemplate: remixMock }))

import {
  isProgram,
  getProgram,
  listChapters,
  rankChaptersNear,
  startChapter,
  createSpaceProgram,
  updateSpaceProgram,
  readProgramGuide,
  setProgramPaused,
  refreshProgramBlueprint,
  attachProgramBlueprint,
  detachProgramBlueprint,
  updateProgramForStaff,
  setProgramPausedForStaff,
  refreshProgramBlueprintForStaff,
  setCircleChannels,
  addCircleToChannel,
  getCircleChannelIds,
  removeCircleFromChannel,
  setChannelOwnerSpace,
  type ChapterSummary,
} from './programs'
// The catalog list reads share the mocked admin client above, so the ADR-870
// leak guard can exercise them FUNCTIONALLY: a program_only clone must never
// come back from either list read.
import { getActiveTemplates, getAllTemplates } from '@/lib/circles/templates-data'
import { promoteNextChannels } from '@/lib/circles/channel-carriers'

beforeEach(() => {
  state.channels = [
    {
      id: PROGRAM_CHANNEL,
      name: 'Meld',
      slug: 'meld',
      description: 'Community coworking',
      cover_image: null,
      category: 'business-support',
      owner_space_id: SPACE,
      template_id: TEMPLATE,
      display_order: 1,
      is_active: true,
    },
    {
      id: PLAIN_CHANNEL,
      name: 'Movement',
      slug: 'movement',
      description: null,
      cover_image: null,
      category: 'movement',
      owner_space_id: null,
      template_id: null,
      display_order: 2,
      is_active: true,
    },
  ]
  state.circles = []
  state.templates = []
  state.circleProfiles = []
  state.spaces = []
  state.circleChannels = []
  state.inserts = []
  state.updates = []
  state.deletes = []
  state.failNextInsert = null
  state.seq = 0
  remixMock.mockReset()
})

describe('isProgram', () => {
  it('true only when the row carries a blueprint', () => {
    expect(isProgram({ template_id: TEMPLATE })).toBe(true)
    expect(isProgram({ template_id: null })).toBe(false)
    expect(isProgram({ template_id: '' })).toBe(false)
    expect(isProgram({})).toBe(false)
  })
})

describe('getProgram', () => {
  it('maps a Program channel by id and by slug', async () => {
    const byId = await getProgram(PROGRAM_CHANNEL)
    expect(byId).toMatchObject({
      id: PROGRAM_CHANNEL,
      name: 'Meld',
      slug: 'meld',
      category: 'business-support',
      ownerSpaceId: SPACE,
      templateId: TEMPLATE,
    })
    const bySlug = await getProgram('meld')
    expect(bySlug?.id).toBe(PROGRAM_CHANNEL)
  })

  it('returns null for a channel without a blueprint (not a Program)', async () => {
    expect(await getProgram(PLAIN_CHANNEL)).toBeNull()
    expect(await getProgram('movement')).toBeNull()
  })
})

describe('listChapters', () => {
  it('real forming|active circles in the channel, biggest first, drafts out', async () => {
    state.circles = [
      { id: 'c1', name: 'A', slug: 'a', type: 'in-person', status: 'forming', city: null, neighborhood: null, latitude: null, longitude: null, member_count: 3, member_cap: 12, topical_channel_id: PROGRAM_CHANNEL },
      { id: 'c2', name: 'B', slug: 'b', type: 'online', status: 'active', city: 'Austin', neighborhood: null, latitude: 30.27, longitude: -97.74, member_count: 9, member_cap: 12, topical_channel_id: PROGRAM_CHANNEL },
      { id: 'c4', name: 'Draft', slug: 'draft', type: 'in-person', status: 'draft', city: null, neighborhood: null, latitude: null, longitude: null, member_count: 0, member_cap: 12, topical_channel_id: PROGRAM_CHANNEL },
      { id: 'c5', name: 'Elsewhere', slug: 'elsewhere', type: 'in-person', status: 'active', city: null, neighborhood: null, latitude: null, longitude: null, member_count: 7, member_cap: 12, topical_channel_id: PLAIN_CHANNEL },
    ]
    const chapters = await listChapters(PROGRAM_CHANNEL)
    expect(chapters.map((c) => c.id)).toEqual(['c2', 'c1'])
    expect(chapters[0]).toMatchObject({ type: 'online', city: 'Austin', memberCount: 9, distanceKm: null })
  })
})

describe('rankChaptersNear (pure)', () => {
  const base: Omit<ChapterSummary, 'id' | 'latitude' | 'longitude'> = {
    name: 'X',
    slug: 'x',
    type: 'in-person',
    status: 'active',
    city: null,
    neighborhood: null,
    memberCount: 5,
    memberCap: 12,
    distanceKm: null,
  }
  const chapter = (id: string, latitude: number | null, longitude: number | null): ChapterSummary => ({
    ...base,
    id,
    latitude,
    longitude,
  })

  it('fills distanceKm and sorts nearest-first; coordless keep null and sort last, stable', () => {
    // Viewer in Austin; far = NYC, near = Round Rock, two coordless in between.
    const input = [
      chapter('far', 40.71, -74.01),
      chapter('no-coords-1', null, null),
      chapter('near', 30.51, -97.68),
      chapter('no-coords-2', 30.5, null), // half a coordinate is no coordinate
    ]
    const ranked = rankChaptersNear(input, 30.27, -97.74)
    expect(ranked.map((c) => c.id)).toEqual(['near', 'far', 'no-coords-1', 'no-coords-2'])
    expect(ranked[0].distanceKm).toBeGreaterThan(0)
    expect(ranked[0].distanceKm).toBeLessThan(50)
    expect(ranked[1].distanceKm).toBeGreaterThan(2000)
    expect(ranked[2].distanceKm).toBeNull()
    expect(ranked[3].distanceKm).toBeNull()
    // Pure: the input array and its rows are untouched.
    expect(input.map((c) => c.id)).toEqual(['far', 'no-coords-1', 'near', 'no-coords-2'])
    expect(input[0].distanceKm).toBeNull()
  })
})

describe('startChapter', () => {
  it('refuses a channel that is not a Program (and never remixes)', async () => {
    await expect(startChapter({ channelId: PLAIN_CHANNEL, profileId: PROFILE })).rejects.toThrow(
      /does not run a Program/,
    )
    expect(remixMock).not.toHaveBeenCalled()
  })

  it('refuses a retired (inactive) Program channel, the review fix (ADR-865)', async () => {
    state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.is_active = false
    await expect(startChapter({ channelId: PROGRAM_CHANNEL, profileId: PROFILE })).rejects.toThrow(
      /not taking new Chapters/,
    )
    expect(remixMock).not.toHaveBeenCalled()
  })

  it('remixes the blueprint and stamps the draft into the Program channel', async () => {
    remixMock.mockImplementation(async ({ templateId }: { templateId: string }) => {
      expect(templateId).toBe(TEMPLATE)
      state.circles.push({ id: 'draft-1', slug: 'meld-atx', status: 'draft', topical_channel_id: null })
      return { circleId: 'draft-1', slug: 'meld-atx' }
    })
    const res = await startChapter({ channelId: PROGRAM_CHANNEL, profileId: PROFILE })
    expect(res).toEqual({ circleId: 'draft-1', slug: 'meld-atx' })
    expect(remixMock).toHaveBeenCalledWith({ templateId: TEMPLATE, profileId: PROFILE })
    expect(state.circles.find((c) => c.id === 'draft-1')!.topical_channel_id).toBe(PROGRAM_CHANNEL)
  })
})

describe('createSpaceProgram', () => {
  beforeEach(() => {
    // The global seed gives SPACE a Program; these tests create one, so the
    // seeded Program moves to another owner (one Program per Space, ADR-865).
    state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.owner_space_id = OTHER_SPACE
    state.circles = [
      {
        id: FLAGSHIP,
        space_id: SPACE,
        status: 'active',
        about: 'Work alongside people building real things.',
        primary_pillar: 'mind',
        topical_channel_id: null,
      },
    ]
    state.circleProfiles = [
      {
        circle_id: FLAGSHIP,
        meetup: { text: 'Tuesdays', length: '90 min' },
        gathering: { text: 'Saturday build day' },
        agreements: ['Show up'],
        pillars_inside: { body: 'Walk breaks' },
        format: 'Cowork sprints',
        size_label: '5 to 12',
        thread: 'Weekly wins',
        remix_options: ['Evening edition'],
      },
    ]
  })

  it('refuses a Space that already runs a Program, writing nothing (ADR-865)', async () => {
    state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.owner_space_id = SPACE
    await expect(
      createSpaceProgram({
        spaceId: SPACE,
        profileId: PROFILE,
        name: 'Meld Again',
        oneLiner: 'A second one.',
        sourceCircleId: FLAGSHIP,
      }),
    ).rejects.toThrow(/already runs a Program/)
    expect(state.inserts).toHaveLength(0)
  })

  it('deletes the orphaned blueprint when the channel insert fails (ADR-865)', async () => {
    state.failNextInsert = 'topical_channels'
    await expect(
      createSpaceProgram({
        spaceId: SPACE,
        profileId: PROFILE,
        name: 'Meld',
        oneLiner: 'Community coworking.',
        sourceCircleId: FLAGSHIP,
      }),
    ).rejects.toThrow(/insert failed/)
    // The blueprint went in first, then was cleaned up: nothing public survives.
    expect(state.deletes).toContainEqual({ table: 'circle_templates' })
    expect(state.templates).toHaveLength(0)
  })

  it('refuses a circle owned by another Space, writing nothing', async () => {
    state.circles[0].space_id = OTHER_SPACE
    await expect(
      createSpaceProgram({
        spaceId: SPACE,
        profileId: PROFILE,
        name: 'Meld',
        oneLiner: 'Community coworking.',
        sourceCircleId: FLAGSHIP,
      }),
    ).rejects.toThrow(/different Space/)
    expect(state.inserts).toHaveLength(0)
    expect(state.updates).toHaveLength(0)
  })

  it('refuses a draft flagship', async () => {
    state.circles[0].status = 'draft'
    await expect(
      createSpaceProgram({
        spaceId: SPACE,
        profileId: PROFILE,
        name: 'Meld',
        oneLiner: 'Community coworking.',
        sourceCircleId: FLAGSHIP,
      }),
    ).rejects.toThrow(/Publish the Circle first/)
    expect(state.inserts).toHaveLength(0)
  })

  it('snapshots the blueprint, creates the Program channel, and stamps Chapter one', async () => {
    const res = await createSpaceProgram({
      spaceId: SPACE,
      profileId: PROFILE,
      name: 'Meld',
      oneLiner: 'Community coworking.',
      sourceCircleId: FLAGSHIP,
    })

    // The blueprint: Space-owned, active, snapshotting circle + profile content.
    const tpl = state.inserts.find((i) => i.table === 'circle_templates')!.row
    expect(tpl).toMatchObject({
      name: 'Meld',
      one_liner: 'Community coworking.',
      about: 'Work alongside people building real things.',
      primary_pillar: 'mind',
      meetup: { text: 'Tuesdays', length: '90 min' },
      gathering: { text: 'Saturday build day' },
      agreements: ['Show up'],
      pillars_inside: { body: 'Walk breaks' },
      format: 'Cowork sprints',
      size_label: '5 to 12',
      thread: 'Weekly wins',
      remix_options: ['Evening edition'],
      owner_space_id: SPACE,
      is_active: true,
    })
    expect(res.templateId).toBe(tpl.id)

    // The channel: owner + blueprint set makes it a Program. 'meld' collides
    // with the seeded channel, so the slug picks up a random suffix.
    const ch = state.inserts.find((i) => i.table === 'topical_channels')!.row
    expect(ch).toMatchObject({
      name: 'Meld',
      category: 'business-support',
      owner_space_id: SPACE,
      template_id: res.templateId,
      is_active: true,
    })
    expect(String(ch.slug)).toMatch(/^meld-[a-z0-9]{3}$/)
    expect(res.channelId).toBe(ch.id)
    expect(res.channelSlug).toBe(ch.slug)

    // The flagship became Chapter one.
    expect(state.circles.find((c) => c.id === FLAGSHIP)!.topical_channel_id).toBe(res.channelId)
  })

  it('stamps the Plan it was produced from on the channel INSERT, and only when given one (PROG-CAL9)', async () => {
    const PLAN = 'eeeeeeee-0000-4000-a000-0000000plan1'
    await createSpaceProgram({
      spaceId: SPACE,
      profileId: PROFILE,
      name: 'Meld',
      oneLiner: 'Community coworking.',
      sourceCircleId: FLAGSHIP,
      spacePlanId: PLAN,
    })
    const ch = state.inserts.find((i) => i.table === 'topical_channels')!.row
    // On the insert itself, never a follow-up write that could fail silently.
    expect(ch.space_plan_id).toBe(PLAN)
    // The blueprint is not a Production of anything; the link belongs to the Channel only.
    const tpl = state.inserts.find((i) => i.table === 'circle_templates')!.row
    expect('space_plan_id' in tpl).toBe(false)
  })

  it('writes no space_plan_id at all when created outside the Plan spine', async () => {
    await createSpaceProgram({
      spaceId: SPACE,
      profileId: PROFILE,
      name: 'Meld',
      oneLiner: 'Community coworking.',
      sourceCircleId: FLAGSHIP,
    })
    const ch = state.inserts.find((i) => i.table === 'topical_channels')!.row
    expect('space_plan_id' in ch).toBe(false)
  })

  it('a source circle without a circle_profiles row gets sane empty fallbacks', async () => {
    state.circleProfiles = []
    await createSpaceProgram({
      spaceId: SPACE,
      profileId: PROFILE,
      name: 'MoFlow',
      oneLiner: 'Move together.',
      sourceCircleId: FLAGSHIP,
    })
    const tpl = state.inserts.find((i) => i.table === 'circle_templates')!.row
    expect(tpl).toMatchObject({
      pillars_inside: {},
      meetup: {},
      gathering: {},
      agreements: [],
      remix_options: [],
      thread: null,
      format: null,
      size_label: null,
    })
  })
})

// ── The ADR-869 editor operations. The global seed already gives SPACE the
//    Program channel (PROGRAM_CHANNEL → TEMPLATE); these add the blueprint row
//    it points at, so the copy-sync writes have something to land on. ──

function seedBlueprintRow() {
  state.templates = [
    {
      id: TEMPLATE,
      slug: 'meld',
      name: 'Meld',
      one_liner: 'Community coworking',
      card: 'Community coworking',
      identity: 'Community coworking',
      about: 'The old snapshot.',
      primary_pillar: 'mind',
      meetup: { text: 'Mondays' },
      owner_space_id: SPACE,
      is_active: true,
    },
  ]
}

describe('updateSpaceProgram (ADR-869)', () => {
  beforeEach(seedBlueprintRow)

  it('refuses a Program another Space runs, writing nothing', async () => {
    await expect(
      updateSpaceProgram({
        spaceId: OTHER_SPACE,
        profileId: PROFILE,
        channelId: PROGRAM_CHANNEL,
        patch: { name: 'Hijack' },
      }),
    ).rejects.toThrow(/different Space/)
    expect(state.updates).toHaveLength(0)
  })

  it('refuses a channel that is not a Program', async () => {
    await expect(
      updateSpaceProgram({
        spaceId: SPACE,
        profileId: PROFILE,
        channelId: PLAIN_CHANNEL,
        patch: { name: 'Nope' },
      }),
    ).rejects.toThrow(/does not run a Program/)
    expect(state.updates).toHaveLength(0)
  })

  it('preserves launch notes while saving, editing and clearing an ordered host guide only on the owning blueprint', async () => {
    const blueprint = state.templates.find(t => t.id === TEMPLATE)!
    const original = { title: 'The invite', body: 'Join us', anchor: 'launch' }
    blueprint.callouts = [original]
    const save = (hostGuide: string) => updateSpaceProgram({
      spaceId: SPACE, profileId: PROFILE, channelId: PROGRAM_CHANNEL, patch: { name: 'Meld' }, hostGuide,
    })
    const text = '1. Welcome everyone.\n2. Ask about the week.\n3. Close.'
    await save(text)
    expect(await readProgramGuide(SPACE, TEMPLATE)).toBe(text)
    expect(await readProgramGuide(OTHER_SPACE, TEMPLATE)).toBeNull()
    await save('New order')
    expect(blueprint.callouts).toEqual([original, { title: 'Host guide', body: 'New order', anchor: 'rhythm' }])
    await expect(save('x'.repeat(4001))).rejects.toThrow('too long')
    await save('')
    expect(blueprint.callouts).toEqual([original])
  })

  it('patches the channel AND the blueprint copy together; the slug never moves', async () => {
    await updateSpaceProgram({
      spaceId: SPACE,
      profileId: PROFILE,
      channelId: PROGRAM_CHANNEL,
      patch: { name: 'Meld 2.0', oneLiner: 'Coworking, sharper.' },
    })

    const channel = state.channels.find((c) => c.id === PROGRAM_CHANNEL)!
    expect(channel).toMatchObject({ name: 'Meld 2.0', description: 'Coworking, sharper.' })
    // Links keep working: the slug is untouched by a rename.
    expect(channel.slug).toBe('meld')

    // The blueprint's display copy follows the same patch.
    const blueprint = state.templates.find((t) => t.id === TEMPLATE)!
    expect(blueprint).toMatchObject({
      name: 'Meld 2.0',
      one_liner: 'Coworking, sharper.',
      card: 'Coworking, sharper.',
      identity: 'Coworking, sharper.',
    })
    // The snapshot content is NOT the copy patch's business.
    expect(blueprint.about).toBe('The old snapshot.')
    expect(state.updates.map((u) => u.table).sort()).toEqual(['circle_templates', 'topical_channels'])
  })

  it('a cover-only patch touches the channel row alone', async () => {
    await updateSpaceProgram({
      spaceId: SPACE,
      profileId: PROFILE,
      channelId: PROGRAM_CHANNEL,
      patch: { coverImage: 'https://cdn.example/meld.jpg' },
    })
    expect(state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.cover_image).toBe('https://cdn.example/meld.jpg')
    expect(state.updates.map((u) => u.table)).toEqual(['topical_channels'])
  })
})

describe('setProgramPaused (ADR-869)', () => {
  it('refuses a Program another Space runs, writing nothing', async () => {
    await expect(
      setProgramPaused({ spaceId: OTHER_SPACE, profileId: PROFILE, channelId: PROGRAM_CHANNEL, paused: true }),
    ).rejects.toThrow(/different Space/)
    expect(state.updates).toHaveLength(0)
    expect(state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.is_active).toBe(true)
  })

  it('pause flips is_active off, resume flips it back on', async () => {
    await setProgramPaused({ spaceId: SPACE, profileId: PROFILE, channelId: PROGRAM_CHANNEL, paused: true })
    expect(state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.is_active).toBe(false)
    // While paused, the switch startChapter respects (ADR-865) is engaged.
    await expect(startChapter({ channelId: PROGRAM_CHANNEL, profileId: PROFILE })).rejects.toThrow(
      /not taking new Chapters/,
    )
    await setProgramPaused({ spaceId: SPACE, profileId: PROFILE, channelId: PROGRAM_CHANNEL, paused: false })
    expect(state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.is_active).toBe(true)
  })
})

describe('refreshProgramBlueprint (ADR-869)', () => {
  beforeEach(() => {
    seedBlueprintRow()
    state.circles = [
      {
        id: FLAGSHIP,
        space_id: SPACE,
        status: 'active',
        about: 'The new way we work together.',
        primary_pillar: 'body',
        topical_channel_id: PROGRAM_CHANNEL,
      },
    ]
    state.circleProfiles = [
      {
        circle_id: FLAGSHIP,
        meetup: { text: 'Thursdays', length: '2 hours' },
        gathering: { text: 'Monthly demo night' },
        agreements: ['Ship something'],
        pillars_inside: { mind: 'Focus blocks' },
        format: 'Build sessions',
        size_label: '6 to 10',
        thread: 'Demo photos',
        remix_options: ['Morning edition'],
      },
    ]
  })

  it('refuses a draft circle, leaving the blueprint untouched', async () => {
    state.circles[0].status = 'draft'
    await expect(
      refreshProgramBlueprint({ spaceId: SPACE, profileId: PROFILE, channelId: PROGRAM_CHANNEL, sourceCircleId: FLAGSHIP }),
    ).rejects.toThrow(/Publish the Circle first/)
    expect(state.updates).toHaveLength(0)
    expect(state.templates[0].about).toBe('The old snapshot.')
  })

  it('refuses a circle owned by another Space', async () => {
    state.circles[0].space_id = OTHER_SPACE
    await expect(
      refreshProgramBlueprint({ spaceId: SPACE, profileId: PROFILE, channelId: PROGRAM_CHANNEL, sourceCircleId: FLAGSHIP }),
    ).rejects.toThrow(/Pick a Circle this Space runs/)
    expect(state.updates).toHaveLength(0)
  })

  it('refuses a Program another Space runs before ever reading the circle', async () => {
    await expect(
      refreshProgramBlueprint({ spaceId: OTHER_SPACE, profileId: PROFILE, channelId: PROGRAM_CHANNEL, sourceCircleId: FLAGSHIP }),
    ).rejects.toThrow(/different Space/)
    expect(state.updates).toHaveLength(0)
  })

  it('rewrites the blueprint snapshot in place; display copy and Chapters stay put', async () => {
    await refreshProgramBlueprint({
      spaceId: SPACE,
      profileId: PROFILE,
      channelId: PROGRAM_CHANNEL,
      sourceCircleId: FLAGSHIP,
    })

    const blueprint = state.templates.find((t) => t.id === TEMPLATE)!
    expect(blueprint).toMatchObject({
      about: 'The new way we work together.',
      primary_pillar: 'body',
      meetup: { text: 'Thursdays', length: '2 hours' },
      gathering: { text: 'Monthly demo night' },
      agreements: ['Ship something'],
      pillars_inside: { mind: 'Focus blocks' },
      format: 'Build sessions',
      size_label: '6 to 10',
      thread: 'Demo photos',
      remix_options: ['Morning edition'],
    })
    // Display copy is updateSpaceProgram's job, not the refresh's.
    expect(blueprint).toMatchObject({ name: 'Meld', one_liner: 'Community coworking' })
    // Only the blueprint row moved: existing Chapters (circles) are untouched.
    expect(state.updates.map((u) => u.table)).toEqual(['circle_templates'])
    expect(state.circles[0].topical_channel_id).toBe(PROGRAM_CHANNEL)
  })
})

describe('catalog guard (source shape): Program blueprints never reach the Starter Circles rail', () => {
  it('the two circle_templates LIST reads filter owner_space_id IS NULL; single reads stay open for Remix', () => {
    const src = readFileSync(join(__dirname, '..', 'circles', 'templates-data.ts'), 'utf8')
    // Exactly two .is guards: getActiveTemplates + getAllTemplates. If a third
    // appeared on getTemplateById/BySlug, starting a Chapter would break; if
    // one vanished, Program blueprints would leak into the global catalog.
    expect(src.match(/\.is\('owner_space_id', null\)/g)?.length).toBe(2)
    const singles = src.slice(src.indexOf('export async function getTemplateById'))
    expect(singles).not.toContain(".is('owner_space_id', null)")
  })

  it('the two LIST reads also filter program_only = false (ADR-870); single reads stay open', () => {
    const src = readFileSync(join(__dirname, '..', 'circles', 'templates-data.ts'), 'utf8')
    // The NULL-owner fence: a Frequency-run Program's blueprint has no owner
    // Space, so the owner filter alone would let it leak into the catalog.
    expect(src.match(/\.eq\('program_only', false\)/g)?.length).toBe(2)
    const singles = src.slice(src.indexOf('export async function getTemplateById'))
    expect(singles).not.toContain(".eq('program_only', false)")
  })
})

// ── The STAFF Program lifecycle (ADR-870). AUTHZ lives in the /channels/[id]/manage
//    action layer (channel.manage); these lock the data-layer invariants. ──

const STARTER = 'eeeeeeee-0000-4000-a000-000starter-1'

describe('attachProgramBlueprint (ADR-870)', () => {
  beforeEach(() => {
    state.circles = [
      {
        id: FLAGSHIP,
        space_id: OTHER_SPACE, // any owner: the staff path has no Space fence
        status: 'active',
       
        about: 'Work alongside people building real things.',
        primary_pillar: 'mind',
        topical_channel_id: null,
      },
    ]
    state.circleProfiles = [
      {
        circle_id: FLAGSHIP,
        meetup: { text: 'Tuesdays', length: '90 min' },
        gathering: { text: 'Saturday build day' },
        agreements: ['Show up'],
        pillars_inside: { body: 'Walk breaks' },
        format: 'Cowork sprints',
        size_label: '5 to 12',
        thread: 'Weekly wins',
        remix_options: ['Evening edition'],
      },
    ]
  })

  it('refuses a channel that already runs a Program, writing nothing', async () => {
    await expect(
      attachProgramBlueprint({
        channelId: PROGRAM_CHANNEL,
        profileId: PROFILE,
        source: { kind: 'circle', circleId: FLAGSHIP },
      }),
    ).rejects.toThrow(/already runs a Program/)
    expect(state.inserts).toHaveLength(0)
    expect(state.updates).toHaveLength(0)
  })

  it('refuses a missing channel', async () => {
    await expect(
      attachProgramBlueprint({
        channelId: '00000000-0000-4000-a000-000000000000',
        profileId: PROFILE,
        source: { kind: 'circle', circleId: FLAGSHIP },
      }),
    ).rejects.toThrow(/not available/)
    expect(state.inserts).toHaveLength(0)
  })

  it('refuses a draft circle as the snapshot source', async () => {
    state.circles[0].status = 'draft'
    await expect(
      attachProgramBlueprint({
        channelId: PLAIN_CHANNEL,
        profileId: PROFILE,
        source: { kind: 'circle', circleId: FLAGSHIP },
      }),
    ).rejects.toThrow(/Publish the Circle first/)
    expect(state.inserts).toHaveLength(0)
  })

  it('circle snapshot: writes a program_only blueprint and stamps template_id on the channel', async () => {
    const res = await attachProgramBlueprint({
      channelId: PLAIN_CHANNEL,
      profileId: PROFILE,
      source: { kind: 'circle', circleId: FLAGSHIP },
    })

    // The blueprint: display copy rides the CHANNEL, content rides the circle
    // snapshot, and the discriminator pair keeps it out of the catalog while
    // is_active stays true for Remix. owner_space_id follows the channel:
    // NULL for a Frequency-run channel.
    const tpl = state.inserts.find((i) => i.table === 'circle_templates')!.row
    expect(tpl).toMatchObject({
      name: 'Movement',
      about: 'Work alongside people building real things.',
      meetup: { text: 'Tuesdays', length: '90 min' },
      agreements: ['Show up'],
      owner_space_id: null,
      program_only: true,
      is_active: true,
    })
    expect(res.templateId).toBe(tpl.id)

    // The channel became a Program.
    const channel = state.channels.find((c) => c.id === PLAIN_CHANNEL)!
    expect(channel.template_id).toBe(res.templateId)
    expect(isProgram(channel as { template_id?: string | null })).toBe(true)
    // The source circle was only READ: it is not pulled into the channel.
    expect(state.circles[0].topical_channel_id).toBeNull()
  })

  it('an owner-Space channel stamps its owner onto the blueprint', async () => {
    state.channels.find((c) => c.id === PLAIN_CHANNEL)!.owner_space_id = SPACE
    await attachProgramBlueprint({
      channelId: PLAIN_CHANNEL,
      profileId: PROFILE,
      source: { kind: 'circle', circleId: FLAGSHIP },
    })
    const tpl = state.inserts.find((i) => i.table === 'circle_templates')!.row
    expect(tpl).toMatchObject({ owner_space_id: SPACE, program_only: true })
  })

  it('starter clone: never mutates the original, and the clone never appears in the catalog reads', async () => {
    state.templates = [
      {
        id: STARTER,
        slug: 'morning-pages',
        name: 'Morning Pages',
        one_liner: 'Write three pages before the day starts.',
        identity: 'Writers who show up early.',
        audience: 'Early risers',
        card: 'Write first.',
        about: 'The original about.',
        primary_pillar: 'expression',
        pillars_inside: { mind: 'Clarity' },
        meetup: { text: 'Daily' },
        gathering: {},
        thread: 'Page counts',
        format: 'Solo, together',
        size_label: '3 to 8',
        agreements: ['No editing'],
        remix_options: [],
        callouts: [],
        image_url: null,
        recommended_journey_pillar: null,
        owner_space_id: null,
        program_only: false,
        is_active: true,
        display_order: 1,
      },
    ]
    const original = JSON.parse(JSON.stringify(state.templates[0]))

    const res = await attachProgramBlueprint({
      channelId: PLAIN_CHANNEL,
      profileId: PROFILE,
      source: { kind: 'starter', templateId: STARTER },
    })

    // A NEW row was cloned; the channel points at the clone, never the original.
    expect(res.templateId).not.toBe(STARTER)
    expect(state.channels.find((c) => c.id === PLAIN_CHANNEL)!.template_id).toBe(res.templateId)

    // The original is byte-for-byte untouched and still in the catalog.
    expect(state.templates.find((t) => t.id === STARTER)).toEqual(original)

    // The clone carries the channel's display copy + the template's content,
    // and the program_only fence.
    const clone = state.templates.find((t) => t.id === res.templateId)!
    expect(clone).toMatchObject({
      name: 'Movement',
      about: 'The original about.',
      agreements: ['No editing'],
      program_only: true,
      owner_space_id: null,
      is_active: true,
    })
    expect(clone.slug).not.toBe('morning-pages')

    // FUNCTIONAL leak guard: both catalog list reads return the original only.
    const active = await getActiveTemplates()
    expect(active.map((t) => t.id)).toEqual([STARTER])
    const all = await getAllTemplates()
    expect(all.map((t) => t.id)).toEqual([STARTER])
  })

  it('refuses to clone anything but a live catalog Starter', async () => {
    state.templates = [
      { id: STARTER, slug: 's', name: 'S', one_liner: '', owner_space_id: SPACE, program_only: false, is_active: true },
    ]
    await expect(
      attachProgramBlueprint({
        channelId: PLAIN_CHANNEL,
        profileId: PROFILE,
        source: { kind: 'starter', templateId: STARTER },
      }),
    ).rejects.toThrow(/from the catalog/)
    state.templates[0].owner_space_id = null
    state.templates[0].program_only = true
    await expect(
      attachProgramBlueprint({
        channelId: PLAIN_CHANNEL,
        profileId: PROFILE,
        source: { kind: 'starter', templateId: STARTER },
      }),
    ).rejects.toThrow(/from the catalog/)
    expect(state.inserts).toHaveLength(0)
  })
})

describe('detachProgramBlueprint (ADR-870)', () => {
  it('refuses a channel that does not run a Program, writing nothing', async () => {
    await expect(
      detachProgramBlueprint({ channelId: PLAIN_CHANNEL, profileId: PROFILE }),
    ).rejects.toThrow(/does not run a Program/)
    expect(state.updates).toHaveLength(0)
  })

  it('clears template_id and soft-retires the blueprint; circles are untouched', async () => {
    state.templates = [{ id: TEMPLATE, slug: 'meld', name: 'Meld', is_active: true, program_only: true, owner_space_id: SPACE }]
    state.circles = [{ id: 'c1', topical_channel_id: PROGRAM_CHANNEL, status: 'active' }]

    await detachProgramBlueprint({ channelId: PROGRAM_CHANNEL, profileId: PROFILE })

    const channel = state.channels.find((c) => c.id === PROGRAM_CHANNEL)!
    expect(channel.template_id).toBeNull()
    // Back to a plain focus area — not a Program any more.
    expect(isProgram(channel as { template_id?: string | null })).toBe(false)
    // The blueprint is retired, never deleted (Chapters copied it at remix time).
    expect(state.templates[0].is_active).toBe(false)
    expect(state.deletes).toHaveLength(0)
    // The circles in the channel stay exactly where they were.
    expect(state.circles[0].topical_channel_id).toBe(PROGRAM_CHANNEL)
  })
})

describe('the staff editor twins work on a Frequency-run (NULL-owner) Program (ADR-870)', () => {
  beforeEach(() => {
    // The seeded Program loses its owner: the Space path can never touch it now.
    state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.owner_space_id = null
    seedBlueprintRow()
    state.templates[0].owner_space_id = null
  })

  it('the Space path refuses it, the staff path edits it (copy sync, slug untouched)', async () => {
    await expect(
      updateSpaceProgram({ spaceId: SPACE, profileId: PROFILE, channelId: PROGRAM_CHANNEL, patch: { name: 'X' } }),
    ).rejects.toThrow(/different Space/)

    await updateProgramForStaff({
      channelId: PROGRAM_CHANNEL,
      profileId: PROFILE,
      patch: { name: 'Meld Community Cowork', oneLiner: 'Cowork with your people.' },
    })
    const channel = state.channels.find((c) => c.id === PROGRAM_CHANNEL)!
    expect(channel).toMatchObject({ name: 'Meld Community Cowork', description: 'Cowork with your people.' })
    expect(channel.slug).toBe('meld')
    expect(state.templates[0]).toMatchObject({
      name: 'Meld Community Cowork',
      one_liner: 'Cowork with your people.',
      card: 'Cowork with your people.',
      identity: 'Cowork with your people.',
    })
  })

  it('pause/resume flips the same retire switch startChapter respects', async () => {
    await setProgramPausedForStaff({ channelId: PROGRAM_CHANNEL, profileId: PROFILE, paused: true })
    expect(state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.is_active).toBe(false)
    await expect(startChapter({ channelId: PROGRAM_CHANNEL, profileId: PROFILE })).rejects.toThrow(
      /not taking new Chapters/,
    )
    await setProgramPausedForStaff({ channelId: PROGRAM_CHANNEL, profileId: PROFILE, paused: false })
    expect(state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.is_active).toBe(true)
  })

  it('refresh re-snapshots from any live circle', async () => {
    state.circles = [
      {
        id: FLAGSHIP,
        space_id: OTHER_SPACE,
        status: 'active',
       
        about: 'The staff-refreshed way.',
        primary_pillar: 'body',
        topical_channel_id: null,
      },
    ]
    state.circleProfiles = []

    await refreshProgramBlueprintForStaff({
      channelId: PROGRAM_CHANNEL,
      profileId: PROFILE,
      sourceCircleId: FLAGSHIP,
    })
    expect(state.templates[0]).toMatchObject({ about: 'The staff-refreshed way.', primary_pillar: 'body' })
    // Display copy is updateProgramForStaff's job, not the refresh's.
    expect(state.templates[0].name).toBe('Meld')
  })
})

// ── The assignment flows (ADR-871): circle ↔ channel ↔ owner Space. ──

describe('setCircleChannels (ADR-871, LIVE-666)', () => {
  const THIRD_CHANNEL = '33333333-3333-4333-8333-333333333333'
  const FOURTH_CHANNEL = '44444444-4444-4444-8444-444444444444'
  beforeEach(() => {
    state.channels.push(
      { id: THIRD_CHANNEL, name: 'Breath', slug: 'breath', category: 'mind', owner_space_id: null, template_id: null, display_order: 3, is_active: true },
      { id: FOURTH_CHANNEL, name: 'Clay', slug: 'clay', category: 'expression', owner_space_id: null, template_id: null, display_order: 4, is_active: true },
    )
    state.circles = [
      { id: FLAGSHIP, name: 'Flagship', slug: 'flagship', type: 'in-person', topical_channel_id: null, status: 'active', member_count: 4, member_cap: 12, city: null, neighborhood: null, latitude: null, longitude: null },
    ]
  })

  // THE CLOSING SCENARIO (the row's own words): a Circle saves three Channels and is found under
  // each; a fourth is refused.
  it('saves three Channels, primary first, and the Circle is found under each; a fourth is refused', async () => {
    await setCircleChannels({ circleId: FLAGSHIP, channelIds: [PLAIN_CHANNEL, PROGRAM_CHANNEL, THIRD_CHANNEL] })
    expect(state.circles[0].topical_channel_id).toBe(PLAIN_CHANNEL)
    expect(state.circleChannels.map((r) => [r.topical_channel_id, r.position])).toEqual([
      [PLAIN_CHANNEL, 1],
      [PROGRAM_CHANNEL, 2],
      [THIRD_CHANNEL, 3],
    ])
    expect(await getCircleChannelIds(FLAGSHIP)).toEqual([PLAIN_CHANNEL, PROGRAM_CHANNEL, THIRD_CHANNEL])
    for (const channelId of [PLAIN_CHANNEL, PROGRAM_CHANNEL, THIRD_CHANNEL]) {
      expect((await listChapters(channelId)).map((c) => c.id), channelId).toEqual([FLAGSHIP])
    }
    expect(await listChapters(FOURTH_CHANNEL)).toEqual([])

    await expect(
      setCircleChannels({ circleId: FLAGSHIP, channelIds: [PLAIN_CHANNEL, PROGRAM_CHANNEL, THIRD_CHANNEL, FOURTH_CHANNEL] }),
    ).rejects.toThrow(/up to three Channels/)
    await expect(addCircleToChannel({ circleId: FLAGSHIP, channelId: FOURTH_CHANNEL })).rejects.toThrow(/up to three Channels/)
    expect(await getCircleChannelIds(FLAGSHIP)).toEqual([PLAIN_CHANNEL, PROGRAM_CHANNEL, THIRD_CHANNEL])
  })

  it('holds the cap in the table too: a fourth position has nowhere to go', async () => {
    await setCircleChannels({ circleId: FLAGSHIP, channelIds: [PLAIN_CHANNEL, PROGRAM_CHANNEL, THIRD_CHANNEL] })
    const { error } = await builder('circle_channels').insert({ circle_id: FLAGSHIP, topical_channel_id: FOURTH_CHANNEL, position: 4 })
    expect(error).not.toBeNull()
    expect(state.circleChannels).toHaveLength(3)
  })

  it('refuses a missing circle or a missing channel, writing nothing', async () => {
    await expect(
      setCircleChannels({ circleId: '00000000-0000-4000-a000-000000000000', channelIds: [PLAIN_CHANNEL] }),
    ).rejects.toThrow(/Circle is not available/)
    await expect(
      setCircleChannels({ circleId: FLAGSHIP, channelIds: [PLAIN_CHANNEL, '00000000-0000-4000-a000-000000000000'] }),
    ).rejects.toThrow(/Channel is not available/)
    expect(state.updates).toHaveLength(0)
    expect(state.circleChannels).toHaveLength(0)
  })

  it('refuses a paused channel the circle does not carry, and keeps one it already does', async () => {
    state.channels.find((c) => c.id === PLAIN_CHANNEL)!.is_active = false
    await expect(setCircleChannels({ circleId: FLAGSHIP, channelIds: [PLAIN_CHANNEL] })).rejects.toThrow(
      /paused and not taking new Circles/,
    )
    expect(state.updates).toHaveLength(0)
    expect(state.circles[0].topical_channel_id).toBeNull()

    // Already in it before the pause: editing the circle's OTHER Channels keeps it.
    state.circles[0].topical_channel_id = PLAIN_CHANNEL
    await setCircleChannels({ circleId: FLAGSHIP, channelIds: [PLAIN_CHANNEL, THIRD_CHANNEL] })
    expect(await getCircleChannelIds(FLAGSHIP)).toEqual([PLAIN_CHANNEL, THIRD_CHANNEL])
  })

  it('an empty list clears the circle back to no Channel', async () => {
    await setCircleChannels({ circleId: FLAGSHIP, channelIds: [PLAIN_CHANNEL, THIRD_CHANNEL] })
    await setCircleChannels({ circleId: FLAGSHIP, channelIds: [] })
    expect(state.circles[0].topical_channel_id).toBeNull()
    expect(state.circleChannels).toHaveLength(0)
    // Only the circle row and its join move: no channel or blueprint write.
    expect(new Set(state.updates.map((u) => u.table))).toEqual(new Set(['circles']))
  })

  it('a failed write puts the previous Channels back and leaves the primary alone', async () => {
    await setCircleChannels({ circleId: FLAGSHIP, channelIds: [PLAIN_CHANNEL, THIRD_CHANNEL] })
    state.failNextInsert = 'circle_channels'
    await expect(setCircleChannels({ circleId: FLAGSHIP, channelIds: [THIRD_CHANNEL] })).rejects.toThrow(/injected/)
    expect(await getCircleChannelIds(FLAGSHIP)).toEqual([PLAIN_CHANNEL, THIRD_CHANNEL])
    expect(state.circles[0].topical_channel_id).toBe(PLAIN_CHANNEL)
  })

  it('the Manage hub add appends, and is a no-op for a Channel already carried', async () => {
    await setCircleChannels({ circleId: FLAGSHIP, channelIds: [PLAIN_CHANNEL] })
    await addCircleToChannel({ circleId: FLAGSHIP, channelId: THIRD_CHANNEL })
    await addCircleToChannel({ circleId: FLAGSHIP, channelId: PLAIN_CHANNEL })
    expect(await getCircleChannelIds(FLAGSHIP)).toEqual([PLAIN_CHANNEL, THIRD_CHANNEL])
    expect(state.circles[0].topical_channel_id).toBe(PLAIN_CHANNEL)
  })

  it('after a Channel delete, the next Channel moves up to primary', async () => {
    await setCircleChannels({ circleId: FLAGSHIP, channelIds: [PLAIN_CHANNEL, THIRD_CHANNEL, PROGRAM_CHANNEL] })
    // What delete_topical_channel does: the join row CASCADEs, the column is SET NULL.
    state.circleChannels = state.circleChannels.filter((r) => r.topical_channel_id !== PLAIN_CHANNEL)
    state.circles[0].topical_channel_id = null
    await promoteNextChannels({ from: builder } as unknown as Parameters<typeof promoteNextChannels>[0], [FLAGSHIP])
    expect(state.circles[0].topical_channel_id).toBe(THIRD_CHANNEL)
    expect(state.circleChannels.map((r) => [r.topical_channel_id, r.position])).toEqual([
      [THIRD_CHANNEL, 1],
      [PROGRAM_CHANNEL, 2],
    ])
  })
})

describe('removeCircleFromChannel (ADR-871, LIVE-666)', () => {
  it('refuses a circle that is not in this channel, writing nothing', async () => {
    state.circles = [{ id: FLAGSHIP, topical_channel_id: PROGRAM_CHANNEL, status: 'active' }]
    await expect(
      removeCircleFromChannel({ circleId: FLAGSHIP, channelId: PLAIN_CHANNEL }),
    ).rejects.toThrow(/not in this Channel/)
    expect(state.updates).toHaveLength(0)
    expect(state.circles[0].topical_channel_id).toBe(PROGRAM_CHANNEL)
  })

  it('clears topical_channel_id for a circle whose only channel it was', async () => {
    state.circles = [{ id: FLAGSHIP, topical_channel_id: PLAIN_CHANNEL, status: 'active' }]
    await removeCircleFromChannel({ circleId: FLAGSHIP, channelId: PLAIN_CHANNEL })
    expect(state.circles[0].topical_channel_id).toBeNull()
  })

  it('taking out the primary moves the next Channel up; taking out a second keeps the primary', async () => {
    state.circles = [{ id: FLAGSHIP, topical_channel_id: null, status: 'active' }]
    await setCircleChannels({ circleId: FLAGSHIP, channelIds: [PLAIN_CHANNEL, PROGRAM_CHANNEL] })
    await removeCircleFromChannel({ circleId: FLAGSHIP, channelId: PLAIN_CHANNEL })
    expect(state.circles[0].topical_channel_id).toBe(PROGRAM_CHANNEL)
    expect(await getCircleChannelIds(FLAGSHIP)).toEqual([PROGRAM_CHANNEL])

    await setCircleChannels({ circleId: FLAGSHIP, channelIds: [PROGRAM_CHANNEL, PLAIN_CHANNEL] })
    await removeCircleFromChannel({ circleId: FLAGSHIP, channelId: PLAIN_CHANNEL })
    expect(state.circles[0].topical_channel_id).toBe(PROGRAM_CHANNEL)
  })
})

describe('setChannelOwnerSpace (ADR-871)', () => {
  beforeEach(() => {
    state.spaces = [
      { id: SPACE, type: 'business' },
      { id: OTHER_SPACE, type: 'nonprofit' },
    ]
  })

  it('refuses a missing channel, a missing Space, and the root Space', async () => {
    await expect(
      setChannelOwnerSpace({
        channelId: '00000000-0000-4000-a000-000000000000',
        profileId: PROFILE,
        spaceId: SPACE,
      }),
    ).rejects.toThrow(/Channel is not available/)
    await expect(
      setChannelOwnerSpace({
        channelId: PLAIN_CHANNEL,
        profileId: PROFILE,
        spaceId: '00000000-0000-4000-a000-000000000000',
      }),
    ).rejects.toThrow(/Space is not available/)
    state.spaces.push({ id: 'root-space', type: 'root' })
    await expect(
      setChannelOwnerSpace({ channelId: PLAIN_CHANNEL, profileId: PROFILE, spaceId: 'root-space' }),
    ).rejects.toThrow(/Space is not available/)
    expect(state.updates).toHaveLength(0)
  })

  it('one owned channel per Space, full stop: a Space that owns ANY channel is refused', async () => {
    // The seed gives SPACE the Program channel; a second owned channel — even a
    // plain, non-Program one — would violate the DB's unique partial index
    // (20270112000000). The pre-check turns that into a sentence.
    await expect(
      setChannelOwnerSpace({ channelId: PLAIN_CHANNEL, profileId: PROFILE, spaceId: SPACE }),
    ).rejects.toThrow(/already owns a Channel/)
    expect(state.updates).toHaveLength(0)
    expect(state.channels.find((c) => c.id === PLAIN_CHANNEL)!.owner_space_id).toBeNull()
  })

  it('re-assigning the same owner to the same channel stays a no-op success', async () => {
    seedBlueprintRow()
    await setChannelOwnerSpace({ channelId: PROGRAM_CHANNEL, profileId: PROFILE, spaceId: SPACE })
    expect(state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.owner_space_id).toBe(SPACE)
  })

  it('assigns an owner to a plain channel without touching any blueprint', async () => {
    await setChannelOwnerSpace({ channelId: PLAIN_CHANNEL, profileId: PROFILE, spaceId: OTHER_SPACE })
    expect(state.channels.find((c) => c.id === PLAIN_CHANNEL)!.owner_space_id).toBe(OTHER_SPACE)
    expect(state.updates.map((u) => u.table)).toEqual(['topical_channels'])
  })

  it('assigning an owner to a Program re-stamps the blueprint owner; program_only stays put', async () => {
    seedBlueprintRow()
    state.templates[0].program_only = true
    await setChannelOwnerSpace({ channelId: PROGRAM_CHANNEL, profileId: PROFILE, spaceId: OTHER_SPACE })

    expect(state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.owner_space_id).toBe(OTHER_SPACE)
    // The ADR-865 catalog fence reads the blueprint's owner: it must follow.
    expect(state.templates[0].owner_space_id).toBe(OTHER_SPACE)
    expect(state.templates[0].program_only).toBe(true)
    expect(state.updates.map((u) => u.table).sort()).toEqual(['circle_templates', 'topical_channels'])
  })

  it('clears back to NULL (Frequency-run), blueprint owner included', async () => {
    seedBlueprintRow()
    state.templates[0].program_only = true
    await setChannelOwnerSpace({ channelId: PROGRAM_CHANNEL, profileId: PROFILE, spaceId: null })

    expect(state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.owner_space_id).toBeNull()
    expect(state.templates[0].owner_space_id).toBeNull()
    // Fenced from the catalog forever: program_only survives the clear.
    expect(state.templates[0].program_only).toBe(true)
  })
})

describe('blueprint exposure guards (source shape, ADR-865): owned blueprints never render or claim as Starters', () => {
  const root = join(__dirname, '..', '..')
  it('the public Starter preview 404s an owned blueprint', () => {
    const src = readFileSync(join(root, 'app', '(main)', 'circles', 'starter', '[slug]', 'page.tsx'), 'utf8')
    expect(src).toMatch(/!t\.isActive \|\| t\.ownerSpaceId\) notFound\(\)/)
  })
  it('the open remix action refuses an owned blueprint', () => {
    const src = readFileSync(join(root, 'app', '(main)', 'circles', 'remix-actions.ts'), 'utf8')
    expect(src).toContain('template.ownerSpaceId')
    expect(src).toMatch(/belongs to a Program/)
  })
})

it('uses the active Program blueprint for every keyed Chapter attempt', async () => {
  const input = { profileId: PROFILE, channelId: PROGRAM_CHANNEL, attemptKey: 'retry' }
  remixMock.mockResolvedValue({ circleId: 'draft-1', slug: 'draft' })
  await startChapter(input)
  expect(remixMock).toHaveBeenCalledWith({
    profileId: PROFILE, templateId: TEMPLATE, chapter: { key: 'retry', channelId: PROGRAM_CHANNEL },
  })
  state.channels.find((c) => c.id === PROGRAM_CHANNEL)!.is_active = false
  await expect(startChapter(input)).rejects.toThrow(/not taking new Chapters/)
  expect(remixMock).toHaveBeenCalledTimes(1)
})
