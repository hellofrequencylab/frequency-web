import { describe, expect, it } from 'vitest'
import { PROJECTS_STARTER_VIEWS, cleanViewName, cleanViewQuery, savedViewHref, viewQueryFromParams, viewQueryKey } from './saved-views'

describe('saved views', () => {
  it('keeps only the keys a view may carry, as short plain words', () => {
    expect(cleanViewQuery({ view: 'board', group: 'owner', plan: 'abc', owner: 'me', status: 'a b', sort: 7, kind: 'x'.repeat(65) })).toEqual({
      view: 'board',
      group: 'owner',
      owner: 'me',
    })
    // The Show button's columns ride in a view too.
    expect(cleanViewQuery({ hide: 'type-labels', show: 'x' })).toEqual({ hide: 'type-labels' })
    expect(cleanViewQuery(null)).toEqual({})
    expect(cleanViewQuery('view=board')).toEqual({})
  })

  it('reads the open address without the open project', () => {
    const params = new URLSearchParams('view=timeline&kind=events&plan=p1&deal=d1&status=overdue')
    expect(viewQueryFromParams((k) => params.get(k))).toEqual({ view: 'timeline', kind: 'events', status: 'overdue' })
  })

  it('names a view on one line, or not at all', () => {
    expect(cleanViewName('  This   week\n ')).toBe('This week')
    expect(cleanViewName('   ')).toBeNull()
    expect(cleanViewName(4)).toBeNull()
    expect(cleanViewName('x'.repeat(80))).toHaveLength(60)
  })

  it('gives two views that open the same thing the same key and address', () => {
    expect(viewQueryKey({ status: 'done', view: 'board' })).toBe(viewQueryKey({ view: 'board', status: 'done' }))
    expect(savedViewHref('/spaces/lab/settings/plans', { status: 'done', view: 'board' })).toBe('/spaces/lab/settings/plans?view=board&status=done')
    expect(savedViewHref('/spaces/lab/settings/plans', {})).toBe('/spaces/lab/settings/plans')
  })

  it('starts Projects with views that survive their own cleaning', () => {
    expect(PROJECTS_STARTER_VIEWS.length).toBeGreaterThan(0)
    for (const v of PROJECTS_STARTER_VIEWS) expect(cleanViewQuery(v.query)).toEqual(v.query)
  })
})
