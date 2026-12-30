import { beforeEach, expect, it, vi } from 'vitest'
import { newestPostedEventSlug } from './posted-event'

const records = vi.hoisted(() => [
  { slug: 'latest', host_id: 'a', status: 'published', visibility: 'public', space_id: 'b', parent_event_id: null, recurrence_rule: null, removed_at: null },
  { slug: 'original', host_id: 'a', status: 'published', visibility: 'public', space_id: 'a', parent_event_id: null, recurrence_rule: null, removed_at: null },
])
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({
  from() {
    let rows = [...records]
    return {
      select() { return this }, or() { return this }, order() { return this }, limit() { return this }, gte() { return this },
      eq(key: keyof typeof records[number], value: unknown) { rows = rows.filter(r => r[key] === value); return this },
      is(key: keyof typeof records[number], value: unknown) { return this.eq(key, value) },
      maybeSingle: async () => ({ data: rows[0] }),
    }
  },
}) }))
beforeEach(() => { records[1].visibility = 'public' })
it('recovers the exact public receipt and never substitutes a newer post after withdrawal', async () => {
  const match = { profileId: 'a', series: false, slug: 'original' }
  expect(await newestPostedEventSlug(match)).toEqual({ slug: 'original', spaceId: 'a' })
  expect(await newestPostedEventSlug({ ...match, profileId: 'b' })).toBeNull()
  records[1].visibility = 'private'
  expect(await newestPostedEventSlug(match)).toBeNull()
  expect((await newestPostedEventSlug({ profileId: 'a', series: false }))?.slug).toBe('latest')
})
