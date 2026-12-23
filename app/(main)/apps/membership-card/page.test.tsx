import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Membership Card: losing or suspending a badge never breaks the member's personal profile QR. The
// page draws the QR from the member's own code (lib/qr, read only here) before and apart from anything
// about physical cards. MOCKED render: the QR and card children are stand-ins, so this proves the page's
// wiring. That no database rule ties the two together is proven on real PostgreSQL in
// test/local-db/card_lifecycle.py.

let cardsOn = true
let codes: { id: string; purpose: string; slug: string; style: unknown }[] = []
const cardSection = vi.fn((_props: { profileId: string }) => <div data-testid="physical">physical card controls</div>)

vi.mock('@/components/templates', () => ({ FocusTemplate: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/settings/profile-qr-card', () => ({ ProfileQrCard: ({ link }: { link: string }) => <div data-testid="qr">{link}</div> }))
vi.mock('@/components/member-cards/my-card-section', () => ({ MyCardSection: (p: { profileId: string }) => cardSection(p) }))
vi.mock('@/lib/auth', () => ({ requireProfileId: async () => 'p-local' }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { handle: 'local-member', display_name: 'Local Member', avatar_url: null } }) }) }) }) }),
}))
vi.mock('@/lib/member-cards/store', () => ({ memberCardsEnabled: () => cardsOn }))
vi.mock('@/lib/qr/member-codes', () => ({ ensureMemberCodes: async () => codes }))
vi.mock('@/lib/qr/render-styled', () => ({ renderStyledQrSvg: () => '<svg/>' }))
vi.mock('@/lib/qr/style', () => ({ parseStyle: () => ({}), withMemberAvatar: () => ({}) }))
vi.mock('@/lib/qr/links', () => ({ shortLinkUrl: (slug: string) => `https://example.test/q/${slug}` }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not found') } }))

const { default: MembershipCardPage } = await import('./page')
const render = async () => renderToStaticMarkup(await MembershipCardPage())

beforeEach(() => {
  cardsOn = true
  codes = [{ id: 'code-1', purpose: 'connect', slug: 'lm-connect', style: null }]
  cardSection.mockClear()
})

describe('the Membership Card page', () => {
  it('shows the profile QR and the physical card controls as two separate sections', async () => {
    const html = await render()
    expect(html).toContain('https://example.test/q/lm-connect')
    expect(html).toContain('physical card controls')
    expect(html.indexOf('data-testid="qr"')).toBeLessThan(html.indexOf('data-testid="physical"'))
  })

  it('still shows the profile QR while physical cards are switched off for the whole site', async () => {
    cardsOn = false
    const html = await render()
    expect(html).toContain('https://example.test/q/lm-connect')
    expect(html).toContain('Physical cards are currently unavailable.')
    expect(cardSection).not.toHaveBeenCalled()
  })

  it('gives a way to retry when the profile code is missing, and keeps the card controls', async () => {
    codes = []
    const html = await render()
    expect(html).toContain('href="/codes"')
    expect(html).toContain('physical card controls')
  })

  it('hands the card controls nothing but the member, so the QR does not ride on a card', async () => {
    await render()
    expect(cardSection).toHaveBeenCalledWith({ profileId: 'p-local' })
  })
})

describe('the profile QR code path', () => {
  it('never reads the card tables or the card library', () => {
    const root = join(__dirname, '..', '..', '..', '..')
    const hits: string[] = []
    const scan = (path: string) => {
      if (statSync(path).isDirectory()) return readdirSync(path).forEach((n) => scan(join(path, n)))
      if (!/\.tsx?$/.test(path) || /\.test\.tsx?$/.test(path)) return
      if (/member_cards|card_faces|card_taps|member-cards/.test(readFileSync(path, 'utf8'))) hits.push(path.slice(root.length + 1))
    }
    for (const p of ['lib/qr', 'app/q', 'components/settings/profile-qr-card.tsx']) scan(join(root, p))
    expect(hits).toEqual([])
  })
})
