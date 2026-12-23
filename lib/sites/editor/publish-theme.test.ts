import { beforeEach, describe, expect, it, vi } from 'vitest'

// THEME DRAFTS: picking a theme changes the draft only. Publishing is when the live site wears it.
const mocks = vi.hoisted(() => ({ preferences: {} as unknown, rpc: vi.fn(), refresh: vi.fn(), sold: vi.fn(), update: vi.fn(), features: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => ({ get: () => 'hearts.example' }), cookies: async () => ({ get: () => ({ value: 'token' }) }) }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceByDomain: async (host: string) => host === 'hearts.example' ? { id: 'space', slug: 'hearts', preferences: mocks.preferences } : null }))
vi.mock('@/lib/sites/site-domain', () => ({ liveSiteDomain: async () => null }))
vi.mock('@/lib/spaces/slug-history', () => ({ currentSlugForOldSlug: async () => null }))
vi.mock('@/lib/sites/site-admin-pass', () => ({ SITE_ADMIN_COOKIE: 'admin', readSiteAdminPass: () => ({ staff: false, profileId: 'owner' }), passOpensSite: () => true }))
vi.mock('@/lib/sites/site-admin', () => ({ siteAdminAllowed: async () => true, readSiteAdminAuthor: async () => ({ name: 'Owner' }) }))
vi.mock('@/lib/entity-blocks/block-data-sources', () => ({ resolveFeatureSourceItems: mocks.features }))
vi.mock('@/lib/sites/site-cache', () => ({ refreshSite: mocks.refresh, getSiteSpace: async (slug: string) => slug === 'hearts' ? { id: 'space', slug, preferences: mocks.preferences } : null }))
vi.mock('@/lib/theme/exclusives', () => ({ soldThemesFor: mocks.sold }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: mocks.rpc,
    from: (table: string) => ({ update: mocks.update, select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === 'spaces' ? { preferences: mocks.preferences, owner_profile_id: 'owner' } : { website_editor: null }, error: null }) }) }) }),
  }),
}))
import { routeSiteHost, siteSubdomainHost } from '@/lib/sites/host'
import { resolveHostedSpace } from '@/lib/sites/hosted'
import { loadWebsiteFeatures } from './live-data'
import { saveWebsiteDraft } from './actions'
import { nextWebsiteState, publishedWebsitePage, resolveWebsiteChromeCta, type WebsiteSnapshot } from './state'
import { addThemeDraft } from './theme-drafts'

const home = { slug: 'home', label: 'Home', doc: { root: {}, content: [] }, seo: { title: '', description: '' }, comments: [] }
const nocturne: WebsiteSnapshot = { theme: 'Midnight', pages: [home] }
const designer = (() => { const r = addThemeDraft(nocturne, 'Designer', 'Light try'); if (!r.ok) throw new Error(r.error); return r.snapshot })()
const rpcNames = () => mocks.rpc.mock.calls.map((c) => c[0])

describe('publishing a theme draft', () => {
  beforeEach(() => {
    mocks.preferences = { siteStyle: { theme: 'midnight' }, theme: 'classic' }
    mocks.rpc.mockReset().mockResolvedValue({ data: true, error: null })
    mocks.refresh.mockReset()
    mocks.update.mockReset().mockReturnValue({ eq: async () => ({ error: null }) })
    mocks.features.mockReset().mockImplementation(async (source: string) => [{ title: source, text: '', price: '', link: '/fixture/' + source }])
    mocks.sold.mockReset().mockResolvedValue({ themes: new Map(), spaceId: 'space' })
  })

  it('saving a draft of another theme, without publishing, never touches the live style', async () => {
    expect(await saveWebsiteDraft('hearts.example', 0, designer)).toMatchObject({ ok: true })
    expect(rpcNames()).toEqual(['save_website_editor'])
    expect(mocks.sold).not.toHaveBeenCalled()
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('publishes a switch and the chosen accent in one transaction then refreshes the site', async () => {
    expect(await saveWebsiteDraft('hearts.example', 0, { ...designer, brand: { accent: '#abc123' } }, true)).toMatchObject({ ok: true })
    expect(mocks.sold).toHaveBeenCalledExactlyOnceWith('space')
    expect(rpcNames()).toEqual(['publish_website_editor'])
    expect(mocks.rpc.mock.calls[0][1].p_effects).toMatchObject({
      expected: { theme: 'classic', siteStyle: { theme: 'midnight' }, megaTheme: null },
      style: { siteStyle: { theme: 'designer' }, megaTheme: { theme: 'designer' } },
      accent: '#abc123',
    })
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.refresh).toHaveBeenCalledWith('hearts')
  })

  it('publishing the theme the site already wears writes no style', async () => {
    expect(await saveWebsiteDraft('hearts.example', 0, nocturne, true)).toMatchObject({ ok: true })
    expect(mocks.sold).not.toHaveBeenCalled()
    expect(rpcNames()).toEqual(['publish_website_editor'])
    expect(mocks.rpc.mock.calls[0][1].p_effects.style).toEqual({})
  })

  it('writes the draft global styles, key-scoped, when they differ from the live ones', async () => {
    expect(await saveWebsiteDraft('hearts.example', 0, { ...nocturne, look: { corners: 'soft' } }, true)).toMatchObject({ ok: true })
    const style = mocks.rpc.mock.calls[0][1].p_effects.style
    expect(Object.keys(style).sort()).toEqual(['siteStyle', 'theme'])
    expect(style.siteStyle).toMatchObject({ theme: 'midnight', corners: 'soft' })
  })

  it('denies an unreadable, privately assigned, or sold theme before publishing any page', async () => {
    mocks.sold.mockResolvedValueOnce(null)
    expect(await saveWebsiteDraft('hearts.example', 0, designer, true)).toMatchObject({ ok: false, error: expect.stringContaining('Publish again') })
    mocks.sold.mockResolvedValueOnce({ themes: new Map([['designer', 'elsewhere']]), spaceId: 'space' })
    expect(await saveWebsiteDraft('hearts.example', 0, designer, true)).toMatchObject({ ok: false })
    expect(await saveWebsiteDraft('hearts.example', 0, { ...nocturne, theme: 'DanielTyack' }, true)).toMatchObject({ ok: false })
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('keeps the live document through failure and serves preview content on both hosts after retry', async () => {
    const previous = nextWebsiteState({ v: 1, revision: 0, draft: nocturne, published: null, versions: [] }, nocturne, true, 'Owner')
    mocks.preferences = { siteStyle: { theme: 'midnight' }, websiteEditor: previous }
    const edited = structuredClone(designer)
    edited.chrome = { cta: { label: 'Book', href: '/book' } }
    edited.pages[0].doc.content = [
      { type: 'SpaceAbout', props: { id: 'intro', body: 'An unpublished introduction' } },
      { type: 'FeatureGrid', props: { id: 'events', source: 'events' } },
      { type: 'FeatureGrid', props: { id: 'products', source: 'offerings' } },
    ]
    const saved = await saveWebsiteDraft('hearts.example', previous.revision, edited)
    if (!saved.ok) throw new Error(saved.error)
    mocks.preferences = { siteStyle: { theme: 'midnight' }, websiteEditor: saved.state }
    const preview = await loadWebsiteFeatures('space', [saved.state.draft.pages[0].doc])
    expect(preview.events[0].href).toBe('/fixture/events')
    expect(preview.products[0].href).toBe('/fixture/offerings')
    const hosts = [siteSubdomainHost('hearts')!, 'hearts.example']
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '23514' } })
    expect(await saveWebsiteDraft('hearts.example', saved.state.revision, edited, true))
      .toMatchObject({ ok: false, error: expect.stringContaining('edits') })
    expect(rpcNames()).toEqual(['save_website_editor', 'publish_website_editor'])
    expect(mocks.refresh).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
    expect(saved.state.draft).toEqual(edited)
    expect(saved.state.published).toEqual(previous.published)
    for (const host of hosts) {
      const site = await resolveHostedSpace(host)
      expect(publishedWebsitePage(site?.preferences, 'home')).toEqual(home)
    }
    const retried = await saveWebsiteDraft('hearts.example', saved.state.revision, edited, true)
    if (!retried.ok) throw new Error(retried.error)
    const request = mocks.rpc.mock.calls[2][1]
    expect(request.p_expected_revision).toBe(saved.state.revision)
    expect(request.p_effects.about).toBe('An unpublished introduction')
    expect(request.p_state.published.pages[0].doc.content[0].props.body).toBe('{{intro}}')
    mocks.preferences = { ...request.p_effects.style, websiteEditor: { published: retried.state.published } }
    expect(mocks.refresh).toHaveBeenCalledExactlyOnceWith('hearts')
    for (const host of hosts) {
      expect(routeSiteHost(host, '/', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/' + host })
      const site = await resolveHostedSpace(host)
      const live = publishedWebsitePage(site?.preferences, 'home')
      if (!live) throw new Error('No published site')
      expect(await loadWebsiteFeatures('space', [live.doc])).toEqual(preview)
      expect(routeSiteHost(host, '/book', '')).toEqual({ kind: 'rewrite', pathname: '/hosted/' + host + '/book' })
    }
    expect(await resolveHostedSpace('unbound.example')).toBeNull()
    for (const base of ['/sites/hearts', '']) {
      expect(resolveWebsiteChromeCta(retried.state.published?.chrome, null, base, { bookHref: '/book', contactHref: null }))
        .toEqual({ label: 'Book', href: base + '/book', external: false })
    }
  })

  it('keeps typed text and previous pages on a failed shared update without any fallback write', async () => {
    const previous = nextWebsiteState({ v: 1, revision: 0, draft: nocturne, published: null, versions: [] }, nocturne, true, 'Owner')
    mocks.preferences = { siteStyle: { theme: 'midnight' }, websiteEditor: previous }
    const edit = structuredClone(nocturne)
    edit.pages[0].doc.content = [{ type: 'SpaceAbout', props: { id: 'intro', body: 'Keep my edits' } }]
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '23514' } })
    expect(await saveWebsiteDraft('hearts.example', 1, edit, true)).toMatchObject({ ok: false, error: expect.stringContaining('edits') })
    expect(rpcNames()).toEqual(['publish_website_editor'])
    expect(edit.pages[0].doc.content[0].props.body).toBe('Keep my edits')
    expect(publishedWebsitePage(mocks.preferences, 'home')).toEqual(home)
  })

  it.each([{ data: false, error: null }, { data: null, error: { code: 'FQ409' } }])('never overwrites concurrent saves or theme changes', async result => {
    mocks.rpc.mockResolvedValueOnce(result)
    expect(await saveWebsiteDraft('hearts.example', 0, designer, true)).toMatchObject({ ok: false, conflict: true })
    expect(rpcNames()).toEqual(['publish_website_editor'])
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('offers an actionable check on a lost response, without a blind retry', async () => {
    mocks.rpc.mockRejectedValueOnce(new Error('Lost connection'))
    expect(await saveWebsiteDraft('hearts.example', 0, designer, true)).toMatchObject({ ok: false, error: expect.stringContaining('Check the website') })
    expect(rpcNames()).toEqual(['publish_website_editor'])
  })

  it('refuses to schedule a switch to another theme', async () => {
    const result = await saveWebsiteDraft('hearts.example', 0, designer, false, new Date(Date.now() + 3_600_000).toISOString())
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('Publish now') })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})
