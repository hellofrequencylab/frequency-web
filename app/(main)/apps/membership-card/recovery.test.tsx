import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const profile = 'local-owner'
const fx = vi.hoisted(() => ({
  handle: null as string | null, error: false, signedIn: true, enabled: true,
  update: vi.fn(), codes: vi.fn(), list: vi.fn(), revalidate: vi.fn(),
  filters: [] as unknown[][], conflict: false, hit: true,
}))
vi.mock('@/components/templates', () => ({ FocusTemplate: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/settings/profile-qr-card', () => ({ ProfileQrCard: () => null }))
vi.mock('@/components/member-cards/my-card-section', () => ({ MyCardSection: () => null }))
vi.mock('@/components/member-cards/my-cards-list', () => ({ MyCardsList: () => <span>Pause your card</span> }))
vi.mock('@/lib/member-cards/store', () => ({ memberCardsEnabled: () => fx.enabled, listMyCards: fx.list }))
vi.mock('@/lib/auth', () => ({ requireProfileId: async () => profile }))
vi.mock('@/lib/qr/member-codes', () => ({ ensureMemberCodes: fx.codes }))
vi.mock('@/lib/qr/render-styled', () => ({ renderStyledQrSvg: vi.fn() }))
vi.mock('@/lib/qr/style', () => ({ parseStyle: vi.fn(), withMemberAvatar: vi.fn() }))
vi.mock('@/lib/qr/links', () => ({ shortLinkUrl: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: fx.revalidate }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: fx.signedIn ? { id: 'session' } : null } }) },
    from: () => {
      let written: { handle: string } | null = null
      return {
        select() { return this },
        update(patch: { handle: string }) { fx.update(patch); written = patch; return this },
        eq(...args: unknown[]) { fx.filters.push(['eq', ...args]); return this },
        is(...args: unknown[]) { fx.filters.push(['is', ...args]); return this },
        async maybeSingle() {
          if (written) return { data: fx.hit ? written : null, error: fx.conflict ? { code: '23505' } : null }
          return fx.error ? { error: { code: 'timeout' }, data: null } : { data: { id: profile, handle: fx.handle } }
        },
      }
    },
  }),
}))

const { default: Page } = await import('./page')
const { claimCardHandle } = await import('./claim-action')
const claim = (value: string, id = profile) => {
  const form = new FormData()
  form.set('handle', value)
  return claimCardHandle(id, '', form)
}

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(fx, { handle: null, signedIn: true, enabled: true, filters: [], error: false, conflict: false, hit: true })
  fx.list.mockResolvedValue([{ id: 'owned' }])
})
describe('member without a handle', () => {
  it.each([null, '', '  '])('offers inline recovery for %s and keeps owned lost-card controls separate', async handle => {
    fx.handle = handle
    const html = renderToStaticMarkup(await Page())
    expect(html).toContain('Choose your profile handle')
    expect(html).toContain('Pause your card')
    expect(fx.list).toHaveBeenCalledWith(profile)
    expect(fx.codes).not.toHaveBeenCalled()
  })
  it('keeps the physical switch off and offers a retry on failed reads', async () => {
    fx.enabled = false
    fx.error = true
    const html = renderToStaticMarkup(await Page())
    expect(html).toContain('Try again')
    expect(html).not.toContain('name="handle"')
    expect(fx.list).not.toHaveBeenCalled()
    expect(fx.codes).not.toHaveBeenCalled()
  })
  it('writes just the normalized handle and compares the current owner and blank value', async () => {
    expect(await claim('  New_Name ')).toBe('')
    expect(fx.update).toHaveBeenCalledWith({ handle: 'new_name' })
    expect(fx.filters).toEqual([['eq', 'auth_user_id', 'session'], ['eq', 'auth_user_id', 'session'], ['eq', 'id', profile], ['is', 'handle', null]])
    expect(fx.revalidate).toHaveBeenCalledWith('/apps/membership-card')
    expect(fx.revalidate).toHaveBeenCalledWith('/codes')
  })
  it('refuses invalid, expired, switched and already claimed accounts before writing', async () => {
    expect(await claim('!')).toContain('3 to 30')
    fx.signedIn = false
    expect(await claim('someone')).toContain('Sign in')
    fx.signedIn = true
    expect(await claim('someone', 'other')).toContain('changed')
    fx.handle = 'existing'
    expect(await claim('someone')).toContain('changed')
    expect(fx.update).not.toHaveBeenCalled()
  })
  it('reports a unique conflict or a lost race without claiming success', async () => {
    fx.handle = ''
    fx.conflict = true
    expect(await claim('someone')).toContain('taken')
    expect(fx.filters).toContainEqual(['eq', 'handle', ''])
    fx.conflict = false
    fx.hit = false
    expect(await claim('someone')).toContain('changed')
    expect(fx.revalidate).not.toHaveBeenCalled()
  })
})
