import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'

// LIVE-4821. A profile listed every event its member hosts or is going to, read on the service role:
// a private dinner or a members-only gathering was named, with its place and time, to any visitor.
// The client stands in for the service role as it behaves: it applies the filters given and no others.

type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, down: '' }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from(table: string) {
  const tests: Array<(r: Row) => boolean> = []
  let single = false
  let limit = 1000
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'order']) q[m] = () => q
  q.limit = (n: number) => { limit = n; return q }
  q.eq = (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q }
  q.neq = (k: string, v: unknown) => { tests.push((r) => r[k] !== v); return q }
  q.is = (k: string, v: unknown) => { tests.push((r) => (r[k] ?? null) === v); return q }
  q.in = (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q }
  q.maybeSingle = () => { single = true; return q }
  q.then = (resolve: (v: unknown) => void) => {
    if (fx.down === table) return resolve({ data: null, error: { message: 'timeout' } })
    const rows = (fx.tables[table] ?? []).filter((r) => tests.every((t) => t(r))).slice(0, limit)
    return resolve({ data: single ? rows[0] ?? null : rows, error: null })
  }
  return q
} }) }))
vi.mock('@/lib/feed/post-origin', () => ({ buildScopeContextResolver: async () => () => null }))
vi.mock('./post-card', () => ({ PostCard: () => null }))
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }))
const { ProfileFeed } = await import('./profile-feed')

const event = (id: string, over: Row): Row => ({
  id, slug: id, title: `[${id}]`, starts_at: '2099-01-01T19:00:00Z', ends_at: null, location: '12 Quiet Lane', city: 'Ojai', hide_address: false,
  is_cancelled: false, status: 'published', removed_at: null, visibility: 'public', scope_type: 'public', scope_id: null, host_id: 'member', ...over,
})
const going = (e: Row, profile_id = 'member'): Row => ({ id: `${e.id}-${profile_id}`, event_id: e.id, profile_id, status: 'going', events: e })

beforeEach(() => {
  const theirs = [
    event('open', {}), event('link-only', { visibility: 'unlisted' }), event('secret', { visibility: 'private' }),
    event('circle', { visibility: 'circle_only', scope_type: 'circle', scope_id: 'c1' }),
    event('draft', { status: 'draft' }), event('removed', { removed_at: '2026-12-01T00:00:00Z' }), event('unset', { visibility: null }),
  ]
  const attended = [
    event('party', { host_id: 'friend' }), event('friends-secret', { host_id: 'friend', visibility: 'private' }),
    event('friends-circle', { host_id: 'friend', visibility: 'circle_only', scope_type: 'circle', scope_id: 'c1' }),
  ]
  fx.down = ''
  fx.tables = {
    events: [...theirs, ...attended],
    event_rsvps: [...attended.map((e) => going(e)), going(theirs[1], 'guest'), going(theirs[2], 'guest')],
    event_cohosts: [{ event_id: 'secret', profile_id: 'cohost', status: 'accepted' }, { event_id: 'secret', profile_id: 'asked', status: 'pending' }],
    memberships: [{ profile_id: 'fellow', circle_id: 'c1', status: 'active' }, { profile_id: 'left', circle_id: 'c1', status: 'removed' }],
  }
})
const render = async (viewer: string | null) =>
  renderToStaticMarkup((await ProfileFeed({ profileId: 'member', profileHandle: 'sample', myProfileId: viewer })) as ReactElement)
const seen = async (viewer: string | null) => [...(await render(viewer)).matchAll(/\[([a-z-]+)\]/g)].map((m) => m[1]).sort()

describe('the events on a member\'s profile', () => {
  it.each([
    ['a signed-out visitor', null, ['open', 'party']],
    ['another member', 'stranger', ['open', 'party']],
    ['someone who left the Circle', 'left', ['open', 'party']],
    ['someone asked to co host who has not said yes', 'asked', ['open', 'party']],
    ['a member of the Circle', 'fellow', ['circle', 'friends-circle', 'open', 'party']],
    ['a guest of the link-only event, but not of a private one its page would refuse', 'guest', ['link-only', 'open', 'party']],
    ['an accepted Co Host', 'cohost', ['open', 'party', 'secret']],
  ])('%s', async (_who, viewer, want) => { expect(await seen(viewer)).toEqual(want) })

  it('the member sees everything they host, and not a private event they could not open', async () => {
    const mine = await seen('member')
    expect(mine).toContain('party')
    expect(mine).not.toContain('friends-secret')
    expect(mine.filter((id) => ['open', 'link-only', 'secret', 'circle', 'draft'].includes(id))).toHaveLength(5)
  })
  it('a read that fails shows less, never more', async () => {
    for (const table of ['event_rsvps', 'event_cohosts', 'memberships']) {
      fx.down = table
      for (const viewer of ['fellow', 'guest', 'cohost', 'stranger']) {
        const allowed: Record<string, string[]> = { fellow: ['circle', 'friends-circle'], guest: ['link-only'], cohost: ['secret'], stranger: [] }
        expect((await seen(viewer)).filter((id) => !['open', 'party', ...allowed[viewer]].includes(id))).toEqual([])
      }
    }
  })
  it('hidden events do not crowd out the public ones', async () => {
    fx.tables.events = [...Array.from({ length: 6 }, (_, n) => event(`hidden-${'abcdef'[n]}`, { visibility: 'private' })), event('open', {})]
    expect(await seen(null)).toEqual(['open', 'party'])
  })
  it('prints the town, not the address, when the host holds the address back', async () => {
    fx.tables.events = [event('open', { hide_address: true })]
    fx.tables.event_rsvps = []
    const html = await render(null)
    expect(html).toContain('Ojai')
    expect(html).not.toContain('12 Quiet Lane')
  })
})
