import { beforeEach, describe, expect, it, vi } from 'vitest'
import { remixTemplate } from './remix'

const m = vi.hoisted(() => ({ from: vi.fn(), templates: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: m.from }) }))
vi.mock('./store', () => ({ stampCircleSpaceId: async (id = 'root') => id }))
vi.mock('./templates-data', () => ({ getActiveTemplates: m.templates, getTemplateById: async (id: string) => id === template.id ? template : null, templatesEnabled: async () => true }))
vi.mock('@/lib/engagement/events', () => ({}))
vi.mock('@/lib/zaps', () => ({}))
vi.mock('@/lib/onboarding/training', () => ({}))
vi.mock('@/lib/pricing/member-leadership', () => ({}))

type Row = Record<string, unknown>
const circles = new Map<string, Row>()
const profiles = new Map<string, Row>()
const memberships = new Map<string, Row>()
const carried: Row[] = []
const template = { id: 'global', slug: 'wildheart', name: 'Wildheart', isActive: true, ownerSpaceId: null,
  callouts: [{ anchor: 'rhythm', title: 'Host guide', body: 'Welcome. Ask a question. Close.' }],
  meetup: 'original', members: ['outsider'], contacts: ['private'], posts: ['secret'] }
const start = (spaceId = 'north', profileId = 'owner', resumeOnly = false) => remixTemplate({
  templateId: 'global', profileId, program: { spaceId, starterSlug: 'wildheart', resumeOnly },
})
let failProfile = false
let failLink = false

beforeEach(() => {
  vi.clearAllMocks()
  circles.clear()
  profiles.clear()
  memberships.clear()
  carried.length = 0
  failProfile = false
  failLink = false
  m.templates.mockResolvedValue([template])
  m.from.mockImplementation((table: string) => {
    if (table === 'circles' || table === 'profiles') {
      const fields: Row = {}
      const read = {
        eq: (field: string, value: string) => { fields[field] = value; return read },
        maybeSingle: async () => ({
          data: table === 'profiles' ? { community_role: 'host' } :
            [...circles.values()].find((row) => Object.keys(fields).every((f) => fields[f] === row[f])) ?? null,
        }),
      }
      return {
        select: () => read,
        update: (patch: Row) => ({ eq: async (_f: string, id: string) => {
          const row = [...circles.values()].find((r) => r.id === id)
          if (row) Object.assign(row, patch)
          return { error: null }
        } }),
        insert: (payload: Row) => ({ select: () => ({ single: async () => {
          const slug = String(payload.slug)
          if (circles.has(slug)) return { error: { code: '23505' } }
          const id = String(circles.size + 1)
          circles.set(slug, { ...payload, id })
          return { data: { id } }
        } }) }),
      }
    }
    if (table === 'circle_profiles' || table === 'memberships') {
      return { upsert: async (data: Row, options: { ignoreDuplicates: boolean }) => {
        if (table === 'circle_profiles' && failProfile) return { error: { message: 'offline' } }
        const rows = table === 'circle_profiles' ? profiles : memberships
        const id = String(data.circle_id)
        if (!options.ignoreDuplicates || !rows.has(id)) rows.set(id, data)
        return { error: null }
      } }
    }
    if (table === 'topical_channels') {
      // The Program whose Starter is `global` (topical_channels.template_id).
      const q = { eq: () => q, limit: () => q, maybeSingle: async () => ({ data: { id: 'wildheart-channel' } }) }
      return { select: () => q }
    }
    if (table === 'circle_channels') {
      return {
        upsert: async (row: Row, options: { onConflict: string; ignoreDuplicates: boolean }) => {
          expect(options).toEqual({ onConflict: 'circle_id,topical_channel_id', ignoreDuplicates: true })
          if (failLink) return { error: { message: 'offline' } }
          if (!carried.some((item) => item.circle_id === row.circle_id && item.topical_channel_id === row.topical_channel_id)) {
            carried.push(row)
          }
          return { error: null }
        },
        select: () => ({ eq: (_f: string, id: string) => ({ order: async () => ({ data: carried.filter((r) => r.circle_id === id) }) }) }),
        delete: () => ({ eq: async (_f: string, id: string) => {
          for (let i = carried.length - 1; i >= 0; i--) if (carried[i].circle_id === id) carried.splice(i, 1)
          return { error: null }
        } }),
        insert: async (rows: Row[]) => { carried.push(...rows); return { error: null } },
      }
    }
    throw new Error(`Unexpected access to ${table}`)
  })
})

describe('Space Starter retries and isolation', () => {
  it('races safely and leaves the original Host’s subsequent edits intact', async () => {
    const [first, second] = await Promise.all([start(), start()])
    expect(second).toEqual(first)
    expect(circles.size).toBe(1)
    profiles.get(first.circleId)!.meetup = 'my revised meetup'
    expect(await start()).toEqual(first)
    expect(profiles.get(first.circleId)?.meetup).toBe('my revised meetup')
    expect(memberships.size).toBe(1)
  })
  it('keeps each Space and each Host separate and copies no people, contacts or posts', async () => {
    const a = await start()
    const b = await start('south', 'editor')
    const c = await start('south', 'second')
    expect(circles.size).toBe(3)
    expect(circles.get(a.slug)).toMatchObject({ host_id: 'owner', space_id: 'north', status: 'draft' })
    expect(circles.get(b.slug)).toMatchObject({ host_id: 'editor', space_id: 'south', status: 'draft' })
    expect(circles.get(c.slug)).toMatchObject({ host_id: 'second', space_id: 'south', status: 'draft' })
    expect([...memberships.values()].map((r) => r.profile_id)).toEqual(['owner', 'editor', 'second'])
    expect(JSON.stringify([...circles.values(), ...profiles.values(), ...memberships.values()])).not.toMatch(/outsider|secret|private/)
  })
  it('recovers an interrupted write without creating another draft', async () => {
    failProfile = true
    await expect(start()).rejects.toThrow('save the Starter')
    failProfile = false
    await start('north', 'owner', true)
    await expect(start('south', 'owner', true)).rejects.toThrow('Check your Space')
    expect([circles.size, profiles.size, memberships.size]).toEqual([1, 1, 1])
  })
  it.each([['status', 'active'], ['host_id', 'new-host'], ['space_id', 'different'], ['origin_template_id', 'private']])(
    'refuses conflicts after a change to %s', async (field, value) => {
      const first = await start()
      circles.get(first.slug)![field] = value
      await expect(start()).rejects.toThrow('Check your Space')
    },
  )
  it('a Program Starter draft carries the Program as its primary Channel, once (ADR-2041)', async () => {
    const first = await start()
    await start()
    expect(carried).toEqual([{ circle_id: first.circleId, topical_channel_id: 'wildheart-channel', position: 1 }])
    expect(circles.get(first.slug)?.topical_channel_id).toBe('wildheart-channel')
  })
  it('rechecks gallery ownership at commit time', async () => {
    m.templates.mockResolvedValue([{ ...template, ownerSpaceId: 'north' }])
    await expect(start()).rejects.toThrow('not available')
    expect(circles.size).toBe(0)
  })
})

describe('personal Chapter retries', () => {
  const chapter = (key = 'first', profileId = 'owner', channelId = 'north') =>
    remixTemplate({ templateId: template.id, profileId, chapter: { key, channelId } })

  it('copies the ordered host guide to the new host editor without putting it on the public Circle', async () => {
    const result = await chapter()
    expect(profiles.get(result.circleId)?.editor_notes).toEqual(template.callouts)
    expect(circles.get(result.slug)).not.toHaveProperty('editor_notes')
  })

  it('repairs an interrupted profile and channel write without replacing edits', async () => {
    failProfile = true
    await expect(chapter()).rejects.toThrow('save the Starter')
    failProfile = false
    failLink = true
    await expect(chapter()).rejects.toThrow('connect this Chapter')
    failLink = false
    const saved = await chapter()
    profiles.get(saved.circleId)!.meetup = 'custom'
    expect(await chapter()).toEqual(saved)
    expect(profiles.get(saved.circleId)?.meetup).toBe('custom')
    expect([circles.size, profiles.size, memberships.size]).toEqual([1, 1, 1])
    expect(circles.get(saved.slug)).toMatchObject({ status: 'draft', topical_channel_id: 'north', host_id: 'owner' })
    expect(carried).toEqual([{ circle_id: saved.circleId, topical_channel_id: 'north', position: 1 }])
  })

  it('converges concurrent attempts while separating new starts, different members and Programs', async () => {
    const [a, b] = await Promise.all([chapter(), chapter()])
    expect(a).toEqual(b)
    expect([circles.size, profiles.size, memberships.size, carried.length]).toEqual([1, 1, 1, 1])
    await chapter('second')
    await chapter('first', 'other')
    await chapter('first', 'owner', 'south')
    expect(circles.size).toBe(4)
  })

  it.each([['status', 'active'], ['host_id', 'other'], ['space_id', 'elsewhere'],
    ['origin_template_id', 'other'], ['topical_channel_id', 'other']])('refuses changed %s', async (field, value) => {
    const first = await chapter()
    circles.get(first.slug)![field] = value
    await expect(chapter()).rejects.toThrow('Check your Chapters')
    expect(circles.size).toBe(1)
  })
})
