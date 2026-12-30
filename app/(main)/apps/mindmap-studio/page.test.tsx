import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Review } from '@/lib/mindmap-studio/task-review'

// MOCKED render of the three Mindmap Studio pages: sign-in, storage and the client children are
// stand-ins, so this proves which state each page shows and what its markup carries. The storage
// rules behind those states are proven in lib/mindmap-studio/*.test.ts.
const owner = '11111111-eeee-4542-8800-000000000001'
const state = vi.hoisted(() => ({
  shared: null as null | { title: string; savedAt: string; map: unknown }, asked: [] as unknown[],
  team: {} as Record<string, unknown>, review: { state: 'choose', maps: [] } as unknown, reviewed: [] as unknown[],
}))
vi.mock('@/lib/auth', () => ({ requireProfileId: async () => 'p-local' }))
vi.mock('@/components/templates', () => ({
  FocusTemplate: ({ title, description, back, children }: { title: string; description: string; back: { href: string; label: string }; children: React.ReactNode }) =>
    <main><a data-back href={back.href}>{back.label}</a><h1>{title}</h1><p>{description}</p>{children}</main>,
}))
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))
vi.mock('@/components/mindmap-studio/studio', () => ({ MindmapStudio: () => <div data-testid="studio" /> }))
vi.mock('@/components/mindmap-studio/shared-view', () => ({ SharedMapView: () => <div data-testid="shared" /> }))
vi.mock('@/components/mindmap-studio/task-review', () => ({
  TaskReview: (p: { branches: unknown[]; focus?: string; connected: boolean; map: { mapId: string } }) =>
    <div data-testid="review" data-count={p.branches.length} data-focus={p.focus ?? ''} data-connected={String(p.connected)} data-map={p.map.mapId} />,
}))
vi.mock('@/lib/mindmap-studio/private-maps', () => ({ sharedMap: async (link: unknown) => { state.asked.push(link); return state.shared },
  teamMaps: async (space: string, map?: string) => { state.asked.push([space, map]); return state.team[space] ?? { state: 'denied' } } }))
vi.mock('@/lib/spaces/operated', () => ({ listSeatedSpaces: async () => Object.keys(state.team).map(id => ({ id, name: id })) }))
vi.mock('@/lib/mindmap-studio/task-review', () => ({ loadTaskReview: async (_p: string, slot: unknown) => { state.reviewed.push(slot); return state.review } }))
vi.mock('@/lib/mindmap-studio/task-handoff', () => { const held = async () => ({ status: 'held' }); return { heldTaskReceiver: held, taskReceiver: held } })
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

const { default: MindmapPage, metadata } = await import('./page')
const { default: ToDosPage } = await import('./to-dos/page')
const { default: TeamPage } = await import('./team/page')
const { default: Loading } = await import('./loading')
const { default: ErrorFace } = await import('./error')
const view = async (shared?: string | string[]) => renderToStaticMarkup(await MindmapPage({ searchParams: Promise.resolve(shared === undefined ? {} : { shared }) }))
const todos = async (review: Review, params: { map?: string | string[]; idea?: string | string[] } = {}) => {
  state.review = review
  return renderToStaticMarkup(await ToDosPage({ searchParams: Promise.resolve(params) }))
}
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map(m => m[1])

beforeEach(() => { state.shared = null; state.asked = []; state.reviewed = []; state.team = {} })

describe('A view link page', () => {
  it('shows one not-found state for an old-format, unknown, repeated or missing link, and never the owner id', async () => {
    const answers = new Set<string>()
    for (const link of [owner + '.1.' + 'A'.repeat(43), 'B'.repeat(43), '', 'nonsense']) {
      const html = await view(link)
      expect(html).toContain('This link is not available')
      expect(html).not.toContain('data-testid="shared"')
      expect(html).not.toContain(owner)
      answers.add(html)
    }
    expect(answers.size).toBe(1)
    // A repeated parameter is refused before anything is looked up.
    state.asked = []
    expect(await view(['B'.repeat(43), 'C'.repeat(43)])).toBe([...answers][0])
    expect(state.asked).toEqual([])
    expect(hrefs([...answers][0])).toEqual(['/apps/mindmap-studio'])
  })
  it('shows a found map by title only, and keeps the address out of referrers and search', async () => {
    state.shared = { title: 'Shared plan', savedAt: '2026-12-20T12:00:00.000Z', map: {} }
    const html = await view('B'.repeat(43))
    expect(html).toContain('<h1>Shared plan</h1>')
    expect(html).toContain('data-testid="shared"')
    expect(html).not.toContain(owner)
    expect(html).not.toContain('p-local')
    expect(metadata).toMatchObject({ title: 'Mindmap Studio', referrer: 'no-referrer', robots: { index: false, follow: false } })
    expect(JSON.stringify(metadata)).not.toContain(owner)
  })
  it('opens the studio with a way back to My apps when there is no link', async () => {
    const html = await view()
    expect(html).toContain('data-testid="studio"')
    expect(hrefs(html)).toEqual(['/apps'])
  })
})

describe('The to-do review page', () => {
  const ready: Review = { state: 'ready', map: { slot: 2, title: 'Launch plan', savedAt: '2026-12-20T12:00:00.000Z', mapId: '33333333-cccc-4333-8333-333333333333', revision: 4 },
    branches: [{ id: 'n1', label: 'Team', depth: 1, under: 'Launch plan' }] }
  it('shows the review for a saved map, says sending is held, and passes the branch the member came from', async () => {
    const html = await todos(ready, { map: '2', idea: 'n1' })
    expect(state.reviewed).toEqual([2])
    expect(html).toContain('<h1>To-dos from Launch plan</h1>')
    expect(html).toContain('data-count="1"')
    expect(html).toContain('data-focus="n1"')
    expect(html).toContain('data-connected="false"')
    expect(hrefs(html)).toContain('/apps/mindmap-studio/to-dos')
  })
  it('passes only the intended branch to the client and never broadens a stale selection', async () => {
    const multiple = { ...ready, branches: [...ready.branches, { id: 'n2', label: 'Private', depth: 1, under: 'Plan' }] }
    expect(await todos(multiple, { map: '2' })).toContain('data-count="2"')
    const single = await todos(multiple, { map: '2', idea: 'n2' })
    expect(single).toContain('data-count="1"')
    expect(single).toContain('data-focus="n2"')
    for (const idea of ['deleted', '', ['n1', 'n2']]) {
      const html = await todos(multiple, { map: '2', idea })
      expect(html).toContain('Branch unavailable')
      expect(html).not.toContain('data-testid="review"')
    }
  })
  it('has an empty state for no saved maps and for a map with no branches, each with a way back', async () => {
    const none = await todos({ state: 'choose', maps: [] })
    expect(state.reviewed).toEqual([null])
    expect(none).toContain('Save a map first')
    expect(hrefs(none)).toEqual(expect.arrayContaining(['/apps/mindmap-studio', '/apps']))
    const bare = await todos({ ...ready, branches: [] }, { map: '2' })
    expect(bare).toContain('This map has no branches yet')
    expect(bare).not.toContain('data-testid="review"')
    expect(hrefs(bare)).toEqual(expect.arrayContaining(['/apps/mindmap-studio/to-dos', '/apps/mindmap-studio', '/apps']))
  })
  it('lists saved maps as links to choose from', async () => {
    const html = await todos({ state: 'choose', maps: [{ slot: 2, title: 'Launch plan', savedAt: '2026-12-20T12:00:00.000Z' }, { slot: 5, title: 'Second', savedAt: '2026-12-19T12:00:00.000Z' }] })
    expect(hrefs(html)).toEqual(expect.arrayContaining(['/apps/mindmap-studio/to-dos?map=2', '/apps/mindmap-studio/to-dos?map=5']))
  })
  it('has denied, missing, save-again and unavailable states, each saying what to do next', async () => {
    const denied = await todos({ state: 'denied' }, { map: '2' })
    expect(denied).toContain('Sign in again to see these maps')
    expect(hrefs(denied)).toContain('/sign-in')
    const missing = await todos({ state: 'missing' }, { map: '2' })
    expect(missing).toContain('This map is not available')
    expect(hrefs(missing)).toContain('/apps/mindmap-studio/to-dos')
    const resave = await todos({ state: 'resave', map: { slot: 2, title: 'Old map', savedAt: '2026-12-20T12:00:00.000Z' } }, { map: '2' })
    expect(resave).toContain('Save this map once more')
    const down = await todos({ state: 'unavailable' }, { map: '2' })
    expect(down).toContain('Your saved maps are unavailable')
    expect(down).toContain('Nothing was changed or sent')
    expect(hrefs(down)).toContain('/apps/mindmap-studio/to-dos?map=2')
    for (const html of [denied, missing, resave, down]) {
      expect(html).not.toContain('data-testid="review"')
      expect(hrefs(html)).toEqual(expect.arrayContaining(['/apps/mindmap-studio', '/apps']))
    }
  })
  it('treats a map number that is not a plain place from 1 to 24 as not there, without guessing', async () => {
    // Places 13 to 24 exist only for an account with the larger allowance. Whether this account
    // has a map there is the server's answer, so the page passes the number on as it is.
    for (const good of ['1', '12', '13', '24']) {
      state.reviewed = []
      await todos({ state: 'missing' }, { map: good })
      expect(state.reviewed).toEqual([Number(good)])
    }
    for (const bad of ['0', '25', '30', '100', '013', '1.5', '2;drop', '-1', ' 2', '']) {
      state.reviewed = []
      await todos({ state: 'missing' }, { map: bad })
      expect(state.reviewed).toHaveLength(1)
      expect(Number.isNaN(state.reviewed[0])).toBe(true)
    }
    state.reviewed = []
    await todos({ state: 'missing' }, { map: ['2', '3'] })
    expect(Number.isNaN(state.reviewed[0])).toBe(true)
  })
})

describe('Loading and failure faces', () => {
  it('marks the loading region busy and gives the error face a retry and a way back to My apps', () => {
    const loading = renderToStaticMarkup(<Loading />)
    expect(loading).toContain('aria-busy="true"')
    expect(loading).toContain('aria-label="Loading Mindmap Studio"')
    const failed = renderToStaticMarkup(<ErrorFace error={Object.assign(new Error('boom ' + owner), { digest: 'd' })} reset={() => {}} />)
    expect(failed).toContain('Mindmap Studio hit a snag')
    expect(failed).toContain('Try again')
    expect(hrefs(failed)).toEqual(['/apps'])
    expect(failed).not.toContain(owner)
  })
})

describe('Maps shared with my Spaces', () => {
  const page = async (params: { space?: string | string[]; map?: string | string[] } = {}) => renderToStaticMarkup(await TeamPage({ searchParams: Promise.resolve(params) }))
  const shared = { state: 'ready', space: { id: 's1', name: 'Sample Studio' }, maps: [{ mapId: 'm1', title: 'Launch plan', savedAt: '2026-12-20T12:00:00.000Z', map: {}, edit: null as unknown }] }
  it('lists maps under each Space, and explains an empty list', async () => {
    expect(await page()).toContain('No shared maps yet')
    state.team = { s1: shared, s2: { state: 'ready', space: { id: 's2', name: 'Second Studio' }, maps: [] } }
    const html = await page()
    expect(html).toContain('Sample Studio')
    expect(html).not.toContain('Second Studio')
    expect(hrefs(html)).toContain('/apps/mindmap-studio/team?space=s1&amp;map=m1')
  })
  it('says so when a list could not be read, instead of calling it empty', async () => {
    state.team = { s1: { state: 'unavailable' } }
    const html = await page()
    expect(html).toContain('could not be read')
    expect(html).not.toContain('No shared maps yet')
  })
  it('opens one map to view, and gives one answer for anything it cannot show', async () => {
    state.team = { s1: shared, s2: { ...shared, maps: [] } }
    const viewing = await page({ space: 's1', map: 'm1' })
    expect(viewing).toContain('<h1>Launch plan</h1>')
    expect(viewing).toContain('data-testid="shared"')
    state.team.s3 = { ...shared, maps: [{ ...shared.maps[0], edit: { slot: 1, revision: 1, token: 't' } }] }
    expect(await page({ space: 's3', map: 'm1' })).toContain('data-testid="studio"')
    const no = await page({ space: 's2', map: 'm1' })
    expect(no).toContain('This map is not available')
    for (const params of [{ space: 'nope', map: 'm1' }, { space: 's1' }, { map: 'm1' }, { space: ['s1', 's1'], map: 'm1' }]) expect(await page(params)).toBe(no)
  })
})
