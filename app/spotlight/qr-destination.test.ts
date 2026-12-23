import { beforeEach, describe, expect, it, vi } from 'vitest'

// A PRINTED CODE KEEPS POINTING AT THE SAME IDENTITY. The real /q resolver, the real personal and Space
// Spotlight pages and their real publish gates, over an in-memory store. The person and the Space share one
// name and one handle on purpose: member handles and Space slugs are separate namespaces, so this is the pair
// a mix-up would show on. Simulated scans, not a printed code or a camera.
type Row = Record<string, unknown>
const fx = vi.hoisted(() => ({ codes: {} as Record<string, Record<string, unknown>>, person: {} as Record<string, unknown>, space: {} as Record<string, unknown>, moved: null as Record<string, unknown> | null, scans: [] as string[] }))

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const SECRET = 'Words only the published page may show'

vi.mock('next/server', async (orig) => ({ ...(await orig<typeof import('next/server')>()), after: (fn: () => unknown) => { void fn() } }))
vi.mock('next/font/local', () => ({ default: () => ({ className: '', variable: '' }) }))
vi.mock('next/font/google', () => new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => ({ className: '', variable: '' })), has: () => true }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const where: Row = {}
      const b: Row = {}
      for (const m of ['select', 'is', 'gte', 'not', 'order', 'limit', 'filter', 'in', 'neq']) b[m] = () => b
      b.eq = (col: string, v: unknown) => { where[col] = v; return b }
      b.maybeSingle = async () => {
        if (table === 'qr_codes') return { data: fx.codes[String(where.slug)] ?? null, error: null }
        if (table === 'profiles') return { data: where.handle === undefined || where.handle === fx.person.handle ? fx.person : null, error: null }
        if (table === 'profile_handle_history') return { data: fx.moved && where.old_handle === fx.moved.old_handle ? fx.moved : null, error: null }
        return { data: null, error: null }
      }
      b.then = (resolve: (v: unknown) => unknown) => resolve({ data: [], count: 0, error: null })
      return b
    },
    rpc: (_fn: string, args: { p_code_id?: string }) => {
      if (args.p_code_id) fx.scans.push(args.p_code_id)
      return { then: (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null }) }
    },
  }),
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => null }))
vi.mock('@/lib/analytics/track', () => ({ track: async () => true }))
vi.mock('@/lib/analytics/server-google-policy', () => ({ requestGoogleAllowed: async () => false }))
vi.mock('@/lib/analytics/ga-client-id', () => ({ readGaIdentity: async () => null }))
vi.mock('@/lib/engagement/events', () => ({ recordEngagementEvent: async () => ({ recorded: true }) }))
vi.mock('@/app/(main)/events/actions', () => ({ setRsvpStatus: async () => ({}), checkInEvent: async () => ({ ok: true }) }))
vi.mock('@/app/c/[token]/route', () => ({ GET: async () => new Response(null) }))
vi.mock('@/lib/entry-points/ab', () => ({ listActiveVariants: async () => [], pickVariant: () => null }))
vi.mock('@/lib/platform-flags', () => ({ referralsEnabled: async () => true }))
vi.mock('@/lib/connections/qr-capture', () => ({ captureQrContact: async () => null }))
vi.mock('@/lib/spotlight/guestbook', () => ({ getGuestbookForOwner: async () => [] }))
vi.mock('@/lib/spotlight/programs', () => ({ getMemberPrograms: async () => ({ circles: [], journeys: [], spaces: [] }) }))
vi.mock('@/lib/billing/connect', () => ({ payoutsLive: async () => false, getConnectStatus: async () => ({ ready: false }) }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: async (slug: string) => (slug === fx.space.slug ? fx.space : null) }))
vi.mock('@/lib/spaces/slug-history', () => ({ currentSlugForOldSlug: async () => null, movedSpacePath: () => '' }))
vi.mock('@/lib/spaces/active-space', () => ({ setActiveSpace: () => {} }))
vi.mock('@/lib/core/anonymous-render', () => ({ markAnonymousRender: () => {} }))
vi.mock('@/lib/spaces/tagline', () => ({ readTagline: async () => SECRET }))
vi.mock('@/components/spotlight/space-spotlight', () => ({ SpaceSpotlight: () => null }))
vi.mock('@/components/spotlight/spotlight-shell', () => ({ SpotlightShell: () => null }))
vi.mock('@/components/spotlight/link-in-bio', () => ({ LinkInBioPage: () => null }))
vi.mock('@/components/widgets/member-profile/member-profile-modules', () => ({ MemberProfileModules: () => null }))

import { GET } from '@/app/q/[slug]/route'
import PersonalPage, { generateMetadata as personalMeta } from './[handle]/page'
import SpacePage, { generateMetadata as spaceMeta } from '@/app/spaces/[slug]/spotlight/page'

const code = (id: string, target: string, owner: string): Row => ({
  id, active: true, valid_from: null, valid_until: null, destination_type: 'url', target_url: target, alt_target_url: null,
  switch_at: null, node_id: null, circle_id: null, event_id: null, purpose: null, owner_profile_id: owner, created_by: owner,
  source_tag: null, space_id: null, splash: null, created_at: '2026-11-01T00:00:00Z',
})

async function scan(slug: string) {
  const res = await GET(new Request(`https://frequency.test/q/${slug}`, { headers: { 'user-agent': IPHONE, cookie: 'fq_consent=granted' } }), { params: Promise.resolve({ slug }) })
  return { url: new URL(res.headers.get('location') ?? 'https://none.test/'), cookies: res.headers.getSetCookie().join('\n') }
}

/** Open the page a scan landed on: its metadata, and whether it rendered or answered 404. */
async function open(path: string) {
  const personal = /^\/spotlight\/([^/]+)$/.exec(path)
  const space = /^\/spaces\/([^/]+)\/spotlight$/.exec(path)
  const notFound = (e: unknown) => {
    if (String((e as { digest?: string }).digest).includes('404')) return false
    throw e
  }
  if (personal) {
    const params = Promise.resolve({ handle: personal[1] })
    return { kind: 'person', meta: await personalMeta({ params }), live: await PersonalPage({ params }).then(() => true, notFound) }
  }
  if (space) {
    const params = Promise.resolve({ slug: space[1] })
    return { kind: 'space', meta: await spaceMeta({ params }), live: await SpacePage({ params }).then(() => true, notFound) }
  }
  throw new Error(`no Spotlight at ${path}`)
}

const publishPerson = (published: boolean) => { fx.person.meta = { spotlight: { enabled: true, published } } }
const publishSpace = (published: boolean) => { fx.space.preferences = { spotlight: { published } } }

beforeEach(() => {
  fx.scans = []
  fx.moved = null
  fx.person = { id: 'person-1', auth_user_id: 'auth-1', handle: 'sample', display_name: 'Sample', bio: SECRET, is_active: true, is_system: false, avatar_url: null, profile_theme: null, nexus_regions: null }
  fx.space = { id: 'space-1', slug: 'sample', name: 'Sample', brandName: null, about: SECRET }
  fx.codes = {
    person: code('code-person', '/spotlight/sample', 'person-1'),
    space: code('code-space', '/spaces/sample/spotlight', 'owner-2'),
  }
  publishPerson(true)
  publishSpace(true)
})

describe('a code for a personal Spotlight and one for a Space Spotlight of the same name', () => {
  it('each opens its own identity', async () => {
    const p = await open((await scan('person')).url.pathname)
    const s = await open((await scan('space')).url.pathname)
    expect(p).toMatchObject({ kind: 'person', live: true, meta: { title: 'Sample (@sample)', alternates: { canonical: '/spotlight/sample' } } })
    expect(s).toMatchObject({ kind: 'space', live: true, meta: { title: 'Sample · Spotlight', alternates: { canonical: '/spaces/sample/spotlight' } } })
  })

  it('unpublishing one leaves the other live, answers 404 and leaks no words in the head', async () => {
    publishPerson(false)
    let p = await open('/spotlight/sample')
    expect(p.live).toBe(false)
    expect(p.meta).toEqual({ title: 'Spotlight', robots: { index: false } })
    expect((await open('/spaces/sample/spotlight')).live).toBe(true)

    publishPerson(true)
    publishSpace(false)
    const s = await open('/spaces/sample/spotlight')
    expect(s.live).toBe(false)
    expect(s.meta).toEqual({ title: 'Spotlight', robots: { index: false } })
    p = await open('/spotlight/sample')
    expect(p.live).toBe(true)
  })

  it('the code, its address and its attribution are the same live, hidden and live again', async () => {
    const seen: string[] = []
    for (const live of [true, false, true]) {
      publishPerson(live)
      publishSpace(live)
      for (const [slug, owner] of [['person', 'person-1'], ['space', 'owner-2']]) {
        const { url, cookies } = await scan(slug)
        expect((await open(url.pathname)).live).toBe(live)
        expect(cookies).toContain(`fq_ref=${owner}`)
        expect(decodeURIComponent(decodeURIComponent(cookies))).toContain(`"code":"${slug}"`)
        expect(url.searchParams.get('utm_source')).toBe('qr_scan')
        expect(url.searchParams.get('utm_campaign')).toBe(`code-${slug}`)
        seen.push(url.toString())
      }
    }
    expect(new Set(seen).size).toBe(2)
    expect(fx.scans).toEqual(['code-person', 'code-space', 'code-person', 'code-space', 'code-person', 'code-space'])
  })
})

// OLD MEMBER HANDLES. A printed personal code stores the address `/spotlight/<handle>`. A member's old handle
// is kept in profile_handle_history (lib/profiles/public-profile.ts) and redirects while it is held for them.
// With no such record the address answers "not here" and names nobody.
// That nobody else can take a held handle is the database's rule: test/local-db/profile_handle_history.py.
describe('a printed personal code after the member changes their handle', () => {
  it('still credits its owner, and the old address answers not here without a name', async () => {
    fx.person.handle = 'sample-renamed'
    const { url, cookies } = await scan('person')
    expect(url.pathname).toBe('/spotlight/sample')
    expect(cookies).toContain('fq_ref=person-1')
    const old = await open(url.pathname)
    expect(old.live).toBe(false)
    expect(old.meta).toEqual({ title: 'Spotlight', robots: { index: false } })
    expect((await open('/spotlight/sample-renamed')).live).toBe(true)
  })

  it('the old address sends people to the new handle while the old one is held for its owner', async () => {
    fx.person.handle = 'sample-renamed'
    fx.moved = { profile_id: 'person-1', old_handle: 'sample', reserved_until: new Date(Date.now() + 86_400_000).toISOString() }
    const { url } = await scan('person')
    await expect(open(url.pathname)).rejects.toMatchObject({ digest: expect.stringContaining(';/spotlight/sample-renamed;') })
    // Once the hold is over the address no longer points at the first member.
    fx.moved.reserved_until = new Date(Date.now() - 1000).toISOString()
    expect((await open(url.pathname)).live).toBe(false)
  })
})
