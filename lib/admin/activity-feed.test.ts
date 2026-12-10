import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))

import { activityFilter, activityWindow, markBulkWrites, mergeActivity, purchaseLabel, snippetOf, type ActivityItem } from './activity-feed'

const item = (id: string, at: string, kind: ActivityItem['kind']): ActivityItem => ({
  id, at, kind, icon: 'post', actor: null, verb: 'posted', subject: null, where: null, amountCents: null, note: null,
})

describe('activity feed helpers', () => {
  it('reads the window and filter off the URL, defaulting safely', () => {
    expect(activityWindow(undefined)).toBe(7)
    expect(activityWindow('30')).toBe(30)
    expect(activityWindow('9999')).toBe(7)
    expect(activityFilter('sale')).toBe('sale')
    expect(activityFilter('nope')).toBeNull()
  })

  it('names a paid checkout kind in words', () => {
    expect(purchaseLabel('space_plan')).toBe('a Space plan')
    expect(purchaseLabel('gift_card')).toBe('a gift card')
    expect(purchaseLabel(null)).toBe('something')
  })

  it('keeps a post snippet to one short line', () => {
    expect(snippetOf('  hello\n\nworld  ')).toBe('hello world')
    expect(snippetOf('')).toBeNull()
    expect(snippetOf('x'.repeat(200), 10)).toHaveLength(10)
  })

  it('merges newest first, filters by kind and caps', () => {
    const rows = [item('a', '2026-12-01T00:00:00Z', 'people'), item('b', '2026-12-03T00:00:00Z', 'sale'), item('c', '2026-12-02T00:00:00Z', 'content')]
    expect(mergeActivity(rows, null, 10).map((r) => r.id)).toEqual(['b', 'c', 'a'])
    expect(mergeActivity(rows, 'sale', 10).map((r) => r.id)).toEqual(['b'])
    expect(mergeActivity(rows, null, 1).map((r) => r.id)).toEqual(['b'])
  })
})

describe('markBulkWrites', () => {
  it('notes rows one actor got in the same instant, and leaves sales and single rows alone', () => {
    const at = '2026-12-09T18:11:34.061Z'
    const row = (id: string, actor: string, kind: ActivityItem['kind'] = 'people'): ActivityItem => ({
      ...item(id, at, kind), icon: kind === 'sale' ? 'ticket' : 'join', actor: { label: actor, href: null, id: actor },
    })
    const out = markBulkWrites([row('a', 'meghan'), row('b', 'meghan'), row('c', 'sam'), row('d', 'x', 'sale'), row('e', 'x', 'sale')])
    expect(out.map((i) => i.note)).toEqual(['Bulk change', 'Bulk change', null, null, null])
  })
})
