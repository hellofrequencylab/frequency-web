import { describe, it, expect, vi, beforeEach } from 'vitest'
import { execSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { mensworkSign, mensworkSignStarting, MENSWORK_SIGNS } from '@/lib/theme/menswork'
import { SiteChrome } from '@/components/sites/site-chrome'
import { siteAdminNavLinks } from '@/components/sites/site-admin-bar'

// SCAN-970: the admin links draw only once the site's check confirms the reader runs the Space. The server
// markup is what every visitor gets, so `gate.admin` stands in for that client answer.
const gate = vi.hoisted(() => ({ admin: true }))
vi.mock('@/components/sites/site-admin-gate', () => ({
  useSiteAdmin: () => gate.admin,
  SiteAdminOnly: ({ children }: { children: React.ReactNode }) => (gate.admin ? children : null),
}))
import { toProfileContext } from './profile-modules'
import type { Space } from './types'
import { PROGRAM_OVERVIEW_KEY, gatheringNote, withoutLeadershipPreferences } from './leadership'

// LIVE-862 / LIVE-3874: the Executive Overview and Yearly Calendar are retired; what remains is the website
// admin links (the Website builder) and the proof a leftover overview never reaches a public surface.

const d = (iso: string) => new Date(`${iso}T12:00:00Z`)

describe('the zodiac signs', () => {
  it('reads the sign on the fixed start lines', () => {
    expect(mensworkSign(d('2027-01-18')).name).toBe('Capricorn')
    expect(mensworkSign(d('2027-01-19')).name).toBe('Aquarius')
    expect(mensworkSign(d('2027-10-22')).name).toBe('Libra')
    expect(mensworkSign(d('2027-10-23')).name).toBe('Scorpio')
    expect(mensworkSign(d('2027-12-20')).name).toBe('Sagittarius')
    expect(mensworkSign(d('2027-12-21')).name).toBe('Capricorn')
  })

  it('marks the day a sign starts, and only that day', () => {
    expect(mensworkSignStarting(d('2027-02-18'))?.name).toBe('Pisces')
    expect(mensworkSignStarting(d('2027-02-19'))).toBeNull()
  })

  it('every glyph is in text presentation', () => {
    expect(MENSWORK_SIGNS).toHaveLength(12)
    for (const s of MENSWORK_SIGNS) expect(s.glyph.endsWith('︎')).toBe(true)
  })

  it('names a gathering note', () => {
    expect(gatheringNote('Imbolc. All circles together.', 'Aquarius')).toBe('Imbolc · mid-Aquarius')
    expect(gatheringNote('All circles together.', 'Aquarius')).toBeNull()
    expect(gatheringNote(null, 'Leo')).toBeNull()
  })
})

// Owner ask 2026-10-08 (LIVE-869): blue admin links at the end of the menu and in a blue footer section.
// Owner 2026-12-15 (LIVE-3874): the Executive Overview and Yearly Calendar are gone from both.
describe('the website admin links', () => {
  const admin = siteAdminNavLinks(
    { editor: '/admin/editor', console: 'https://frequencylocal.com/spaces/heart-on-fire/manage' },
    'editor',
  )
  const chrome = (skin: boolean) =>
    renderToStaticMarkup(
      <SiteChrome
        brandName="Heart on Fire"
        homeHref="/"
        links={[{ href: '/about', label: 'About' }]}
        cta={null}
        themeFonts
        skin={skin ? { theme: 'menswork', season: 'fall' } : null}
        admin={admin}
      >
        <p>Body</p>
      </SiteChrome>,
    )
  const navOf = (html: string) => html.slice(html.indexOf('class="hs-nav"'), html.indexOf('</nav>', html.indexOf('class="hs-nav"')))
  beforeEach(() => {
    gate.admin = true
  })

  it('lists the Website builder alone, for every theme', () => {
    for (const theme of [undefined, 'wildheart', 'network'] as const) {
      const { menu } = siteAdminNavLinks({ editor: '/admin/editor', console: '/c' }, null, theme)
      expect(menu.map((l) => l.label)).toEqual(['Website builder'])
    }
  })

  it('a visitor who is not the Space admin sees no admin links, in the menu or the footer (SCAN-970)', () => {
    gate.admin = false
    const html = chrome(true)
    expect(html).not.toContain('class="hs-nav-admin"')
    expect(html).not.toContain('class="hs-admin"')
    expect(html).not.toContain('/admin/editor')
    expect(html).not.toContain('Manage on Frequency')
  })

  it('the one menu ends with the blue admin link, after the pages, and names no retired page', () => {
    const nav = navOf(chrome(true))
    expect(nav.indexOf('About')).toBeLessThan(nav.indexOf('class="hs-nav-admin"'))
    // The colon is its own span so a theme (Wildheart's chip) can drop it; the other themes still read "Admin:".
    expect(nav).toMatch(/hs-nav-admin-tag">Admin<span class="hs-nav-admin-colon">:<\/span>/)
    expect(nav).toMatch(/href="\/admin\/editor" aria-current="page">Website builder/)
    expect(nav).not.toMatch(/Executive Overview|Yearly Calendar|\/admin\/overview|\/admin\/calendar/)
  })

  it('the footer has a blue admin section with the builder and the console', () => {
    const html = chrome(true)
    const foot = html.slice(html.indexOf('class="hs-admin"'))
    expect(foot).toContain('Website builder')
    expect(foot).not.toMatch(/Executive Overview|Yearly Calendar/)
    expect(foot).toContain('href="https://frequencylocal.com/spaces/heart-on-fire/manage"')
    expect(html.indexOf('class="hs-admin"')).toBeLessThan(html.indexOf('class="hs-footer"'))
  })

  it('the retired pages and the console Leadership page are gone', () => {
    expect(existsSync('components/sites/admin/site-overview.tsx')).toBe(false)
    expect(existsSync('components/sites/admin/site-calendar.tsx')).toBe(false)
    expect(existsSync('app/(main)/spaces/[slug]/manage/leadership/page.tsx')).toBe(false)
  })
})

describe('🔴 a leftover overview never reaches a public surface', () => {
  const space = {
    id: 's1',
    slug: 'heart-on-fire',
    name: 'Heart on Fire',
    type: 'nonprofit',
    preferences: { theme: 'menswork', [PROGRAM_OVERVIEW_KEY]: '## Open decisions\n\nMoney TBD.' },
  } as unknown as Space

  it('the public profile projection (the Space page, the website, every block) drops it', () => {
    const ctx = toProfileContext(space)
    expect(ctx.preferences).toEqual({ theme: 'menswork' })
    expect(JSON.stringify(ctx)).not.toContain('Money TBD')
  })

  it('strips nothing else, and hands back the same object when there is nothing to strip', () => {
    const plain = { theme: 'menswork' }
    expect(withoutLeadershipPreferences(plain)).toBe(plain)
    expect(withoutLeadershipPreferences(null)).toBeNull()
  })

  it('only the leadership module names the key', () => {
    // The key as a string literal: the one way code can name it besides PROGRAM_OVERVIEW_KEY.
    const names = execSync(`git grep -l -E "['\\"]programOverview['\\"]" -- app lib components`, { encoding: 'utf8' })
      .split('\n')
      .filter((f) => f && !/\.test\.tsx?$/.test(f))
    expect(names).toEqual(['lib/spaces/leadership.ts'])
  })
})
