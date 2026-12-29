import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PRIVATE_THEME_SITES, SITE_THEMES, SITE_THEME_DEFS, isPrivateTheme, mayWearTheme, themesForSpace } from '@/lib/theme/site-style'
import { THEME_LIBRARY, themeIdFromSlug } from '@/lib/themes/library'
import { THEME_SHARE_CARDS } from '@/lib/themes/share-cards'
import { PREVIEW_KIT_ORDER } from '@/lib/theme/preview-tokens'
import { WIZARD_THEMES } from '@/lib/spaces/create-wizard'
import { WEBSITE_THEMES_LIVE } from '@/lib/sites/editor/state'
import { AUDIT_THEMES } from '@/lib/theme-audit/themes'

// PRIVATE THEMES (owner ask 2026-11-22: "themes for different sites, that won't go in the public system"). A private theme is
// offered only to the Spaces it is assigned to (PRIVATE_THEME_SITES) and never reaches a public surface. This walks every
// public list and fails the moment a private id appears on one, and pins who may wear what.

const privateIds = SITE_THEME_DEFS.map((t) => t.id).filter(isPrivateTheme)
const read = (path: string) => readFileSync(path, 'utf8')
/** Every /themes/<slug> address a source file names, as the theme id each one shows. */
const themeIdsLinkedFrom = (path: string) =>
  [...read(path).matchAll(/\/themes\/([a-z0-9-]+)/g)].map((m) => themeIdFromSlug(m[1])).filter((id): id is string => !!id)

describe('private themes', () => {
  it('names the sites of every private theme, and only of private themes', () => {
    expect(privateIds.length).toBeGreaterThan(0)
    expect(Object.keys(PRIVATE_THEME_SITES).sort()).toEqual([...privateIds].sort())
  })

  it('never reach a public list', () => {
    const publicLists: Record<string, readonly string[]> = {
      SITE_THEMES: SITE_THEMES.map((t) => t.id),
      THEME_LIBRARY: THEME_LIBRARY.map((t) => t.id),
      THEME_SHARE_CARDS: THEME_SHARE_CARDS.map((c) => c.id),
      PREVIEW_KIT_ORDER,
      WIZARD_THEMES: WIZARD_THEMES.map((t) => t.id),
      '/themes showcase (KIT_THEMES)': [...read('components/frequency/site/pages/themes/frequency-themes.tsx').matchAll(/theme: '([a-z0-9-]+)'/g)].map((m) => m[1]),
      'app/sitemap.ts': themeIdsLinkedFrom('app/sitemap.ts'),
      'app/llms.txt/route.ts': themeIdsLinkedFrom('app/llms.txt/route.ts'),
    }
    for (const [list, ids] of Object.entries(publicLists)) {
      expect(ids.filter(isPrivateTheme), `${list} names a private theme`).toEqual([])
    }
  })

  it('bars a public theme sold as an exclusive to every Space but its owner (LIVE-4200)', () => {
    const themes = new Map<string, string | null>([['bold', 'owner-id'], ['cyberwitch', null]])
    expect(mayWearTheme('bold', 'anyone', 'new-world', { themes, spaceId: 'owner-id' })).toBe(true)
    expect(mayWearTheme('bold', 'anyone', 'new-world', { themes, spaceId: 'other-id' })).toBe(false)
    // A theme whose owning Space is gone stays retired: nobody may take it up again.
    expect(mayWearTheme('cyberwitch', 'anyone', 'new-world', { themes, spaceId: 'other-id' })).toBe(false)
    // The Space that already wears it keeps it, and an unsold public theme stays open to all.
    expect(mayWearTheme('bold', 'anyone', 'bold', { themes, spaceId: 'other-id' })).toBe(true)
    expect(mayWearTheme('designer', 'anyone', 'new-world', { themes, spaceId: 'other-id' })).toBe(true)
  })

  it('may be worn only by an assigned Space, or one that already wears it', () => {
    expect(mayWearTheme('network', 'the-group', 'network')).toBe(true)
    // Merged into their kits (LIVE-4252): The Group and Royal Temple are offered the old two no more.
    expect(mayWearTheme('network', 'the-group-oceanside', 'new-world')).toBe(false)
    expect(mayWearTheme('temple', 'royaltemple', 'new-world')).toBe(false)
    expect(mayWearTheme('network', 'someone-else', 'new-world')).toBe(false)
    expect(mayWearTheme('temple', null, 'new-world')).toBe(false)
    // Aiden Tyack (owner 2026-11-22: "@aidentyack will own Vanta and Aidentyack.com") is drawn for aidentyack.com alone.
    expect(mayWearTheme('aiden-tyack', 'aidentyack', 'frequency')).toBe(true)
    expect(mayWearTheme('aiden-tyack', 'vanta', 'services')).toBe(false)
    expect(mayWearTheme('daniel-tyack', 'danieltyack', 'frequency')).toBe(true)
    expect(mayWearTheme('daniel-tyack', 'someone-else', 'new-world')).toBe(false)
    expect(mayWearTheme('copper-armory', 'consciouscopperarmory', 'new-world')).toBe(true)
    expect(mayWearTheme('copper-armory', 'someone-else', 'new-world')).toBe(false)
    // Jack Up the Vibe (owner 2026-12-08: "program this theme kit into themes") is drawn for its own Space alone.
    expect(mayWearTheme('jack-up-the-vibe', 'jack-up-the-vibe', 'new-world')).toBe(true)
    expect(mayWearTheme('jack-up-the-vibe', 'someone-else', 'new-world')).toBe(false)
    // Default is every unpicked Space's read fallback, so a save may return to it; no picker offers it (below).
    expect(mayWearTheme('frequency', 'someone-else', 'new-world')).toBe(true)
    // Public themes are open to every Space; an unknown id to none.
    for (const t of SITE_THEMES) expect(mayWearTheme(t.id, 'someone-else', 'new-world'), t.id).toBe(true)
    expect(mayWearTheme('not-a-theme', 'the-group', 'network')).toBe(false)
  })

  it('offers a Space the public themes plus its own private ones, and never offers Default', () => {
    expect(themesForSpace('someone-else')).toEqual(SITE_THEMES)
    expect(themesForSpace(null)).toEqual(SITE_THEMES)
    expect(themesForSpace('the-group').map((t) => t.id)).toEqual(SITE_THEMES.map((t) => t.id))
    // Royal Temple is barred from Temple Kit (owner 2026-12-29, LIVE-4962): every other public theme stays.
    expect(themesForSpace('royaltemple').map((t) => t.id)).toEqual(SITE_THEMES.map((t) => t.id).filter((id) => id !== 'temple-kit'))
    expect(themesForSpace('danieltyack').map((t) => t.id)).toEqual([...SITE_THEMES.map((t) => t.id), 'daniel-tyack'])
    expect(themesForSpace('aidentyack').map((t) => t.id)).toEqual([...SITE_THEMES.map((t) => t.id), 'aiden-tyack'])
    expect(themesForSpace('danieltyack').map((t) => t.id)).toEqual([...SITE_THEMES.map((t) => t.id), 'daniel-tyack'])
    expect(themesForSpace('someone-else').some((t) => t.id === 'daniel-tyack')).toBe(false)
    expect(WEBSITE_THEMES_LIVE.has('DanielTyack')).toBe(false)
    expect(themesForSpace('jack-up-the-vibe').map((t) => t.id)).toEqual([...SITE_THEMES.map((t) => t.id), 'jack-up-the-vibe'])
    expect(themesForSpace('someone-else').some((t) => t.id === 'jack-up-the-vibe')).toBe(false)
    // Released by the owner 2026-12-08 (LIVE-3175): a published Jack Up the Vibe site is served.
    expect(WEBSITE_THEMES_LIVE.has('JackUpTheVibe')).toBe(true)
    expect(AUDIT_THEMES.find((t) => t.id === 'daniel-tyack')).toMatchObject({ skin: null, offered: false })
    expect(themesForSpace('consciouscopperarmory').map((t) => t.id)).toEqual([...SITE_THEMES.map((t) => t.id), 'copper-armory'])
    expect(themesForSpace('someone-else').some((t) => t.id === 'copper-armory')).toBe(false)
    expect(WEBSITE_THEMES_LIVE.has('CopperArmory')).toBe(false)
    expect(AUDIT_THEMES.find((t) => t.id === 'copper-armory')).toMatchObject({ skin: null, offered: false })
    expect(mayWearTheme('meld', 'meld', 'new-world')).toBe(true)
    expect(mayWearTheme('meld', 'someone-else', 'new-world')).toBe(false)
    expect(themesForSpace('meld').map((t) => t.id)).toEqual([...SITE_THEMES.map((t) => t.id), 'meld'])
    expect(themesForSpace('someone-else').some((t) => t.id === 'meld')).toBe(false)
    expect(WEBSITE_THEMES_LIVE.has('Meld')).toBe(false)
    expect(AUDIT_THEMES.find((t) => t.id === 'meld')).toMatchObject({ skin: null, offered: false })
    expect(mayWearTheme('hearts-on-fire', 'heart-on-fire', 'new-world')).toBe(true)
    expect(mayWearTheme('hearts-on-fire', 'someone-else', 'new-world')).toBe(false)
    expect(themesForSpace('heart-on-fire').map((t) => t.id)).toEqual([...SITE_THEMES.map((t) => t.id), 'hearts-on-fire'])
    expect(themesForSpace('someone-else').some((t) => t.id === 'hearts-on-fire')).toBe(false)
    expect(WEBSITE_THEMES_LIVE.has('HeartsOnFire')).toBe(false)
    expect(AUDIT_THEMES.find((t) => t.id === 'hearts-on-fire')).toMatchObject({ skin: null, offered: false })
    // Shear (owner 2026-12-14: "Create the Space and build out a theme called Shear") is drawn for the Space `shearkarma` alone.
    // Released for publishing with its public render, its lockup and the nine-page site kit.
    expect(mayWearTheme('shear', 'shearkarma', 'new-world')).toBe(true)
    expect(mayWearTheme('shear', 'someone-else', 'new-world')).toBe(false)
    expect(themesForSpace('shearkarma').map((t) => t.id)).toEqual([...SITE_THEMES.map((t) => t.id), 'shear'])
    expect(themesForSpace('someone-else').some((t) => t.id === 'shear')).toBe(false)
    expect(WEBSITE_THEMES_LIVE.has('Shear')).toBe(true)
    expect(AUDIT_THEMES.find((t) => t.id === 'shear')).toMatchObject({ skin: null, offered: false })
    // Travel was held back while its kit was built (LIVE-3230) and is offered to every Space since LIVE-3245.
    expect(themesForSpace('someone-else').some((t) => t.id === 'travel')).toBe(true)
    expect(mayWearTheme('travel', 'someone-else', 'new-world')).toBe(true)
    expect(WEBSITE_THEMES_LIVE.has('Travel')).toBe(true)
    expect(AUDIT_THEMES.find((t) => t.id === 'travel')).toMatchObject({ skin: 'travel', offered: true })
    // Celestial, the public twin of The Celestial Table, was held back the same way and is offered to every Space since LIVE-4343;
    // the private Celestial Table stays with its own Space.
    expect(themesForSpace('someone-else').some((t) => t.id === 'celestial')).toBe(true)
    expect(mayWearTheme('celestial', 'someone-else', 'new-world')).toBe(true)
    expect(WEBSITE_THEMES_LIVE.has('Celestial')).toBe(true)
    expect(themesForSpace('someone-else').some((t) => t.id === 'celestial-table')).toBe(false)
    // Boutique, the public twin of Shear, the same way since LIVE-4282; Shear stays with its own Space.
    expect(themesForSpace('someone-else').some((t) => t.id === 'boutique')).toBe(true)
    expect(mayWearTheme('boutique', 'someone-else', 'new-world')).toBe(true)
    expect(WEBSITE_THEMES_LIVE.has('Boutique')).toBe(true)
    expect(themesForSpace('someone-else').some((t) => t.id === 'shear')).toBe(false)
    for (const slug of ['someone-else', 'the-group', 'royaltemple']) expect(themesForSpace(slug).some((t) => t.id === 'frequency'), slug).toBe(false)
  })

  it('leaves a theme another Space bought outright out of the pickers (LIVE-4201)', () => {
    expect(themesForSpace('someone-else', ['bold']).some((t) => t.id === 'bold')).toBe(false)
    expect(themesForSpace('someone-else', ['bold'])).toHaveLength(SITE_THEMES.length - 1)
    expect(themesForSpace('the-group', ['bold', 'cyberwitch']).map((t) => t.id)).toEqual([...SITE_THEMES.filter((t) => t.id !== 'bold' && t.id !== 'cyberwitch').map((t) => t.id)])
  })
})
