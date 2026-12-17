import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ALLOY_METALS, alloyMetal, alloyMetalInks } from '@/lib/theme/alloy'
import { ALLOY_EMAIL_TYPES, alloyKitEmail } from '@/lib/theme/alloy-kit-email'
import { ALLOY_KIT_CSS } from '@/components/sites/alloy-css'
import { COPPER_ARMORY_KIT_CSS } from '@/components/sites/copper-armory-css'
import { SITE_THEMES, isPrivateTheme, mayWearTheme } from '@/lib/theme/site-style'
import { isThemeFeatureId } from '@/lib/themes/theme-feature-data'
import { asSpotlightLayoutId, spaceLayoutId, spaceLooksFor } from '@/lib/spotlight/layouts'
import { THEME_LIBRARY } from '@/lib/themes/library'
import { loadKit } from '@/lib/sites/kits/registry'
import { skinCss } from '@/components/sites/site-chrome'

// ALLOY (LIVE-4291): a public theme on the shared `--ca-*` kit, under its own root with a metal dial, carrying none of the
// private theme's names, words or photographs. Released to every Space with its library entry (LIVE-4293); redrawn as the
// alchemist's study with Gold, Silver and Black gold, one per site (LIVE-4436).

const read = (f: string) => readFileSync(f, 'utf8')
const KIT_FILES = ['lib/theme/alloy.ts', 'lib/theme/alloy-kit-email.ts', 'components/sites/alloy-css.ts', 'components/sites/alloy-pages.ts', 'components/sites/alloy-site.tsx', 'components/sites/alloy-public.tsx', 'lib/spotlight/alloy-space-page.ts', 'components/spotlight/alloy-kit-layouts.tsx', 'components/sites/editor/alloy-site-preview.tsx', 'lib/sites/kits/alloy-site.ts']

describe('Alloy', () => {
  it('is released: public, any Space may wear it, in the pickers and the library, and never on the Own This Theme list', () => {
    expect(isPrivateTheme('alloy')).toBe(false)
    expect(mayWearTheme('alloy', 'someone-else', 'new-world')).toBe(true)
    expect(SITE_THEMES.some((t) => t.id === 'alloy')).toBe(true)
    expect(THEME_LIBRARY.some((t) => t.id === 'alloy')).toBe(true)
    expect(isThemeFeatureId('alloy')).toBe(true)
    expect(read('lib/theme/exclusive-sale.ts')).not.toContain("'alloy'")
  })

  it('is the alchemist\'s study under its own root: the kit\'s sheet re-rooted, then its own grounds, faces and metals, never copper', () => {
    expect(ALLOY_KIT_CSS.startsWith(COPPER_ARMORY_KIT_CSS.replaceAll('[data-house-theme="copper-armory"]', '[data-house-theme="alloy"]'))).toBe(true)
    expect(ALLOY_KIT_CSS).not.toContain('data-house-theme="copper-armory"')
    for (const metal of ['silver', 'black-gold']) expect(ALLOY_KIT_CSS).toContain(`[data-house-theme="alloy"][data-ca-metal="${metal}"]`)
    expect(ALLOY_KIT_CSS).not.toContain('data-ca-metal="gold"')
    // The study restates every ground, face and the plate after the kit's copper defaults, so no copper token is left standing.
    const study = ALLOY_KIT_CSS.slice(COPPER_ARMORY_KIT_CSS.length)
    for (const token of ['--ca-forge-900', '--ca-cream-100', '--ca-copper-400', '--ca-grad-copper', '--ca-text-on-copper', '--ca-font-display', '--ca-font-body', '--ca-grad-ember-glow']) expect(study).toContain(token + ':')
    expect(study).toContain("'Cinzel'")
    expect(study).not.toMatch(/#c98663|#bd7654|Oswald/i)
  })

  it('reads the metal from the accent dial by id, label or hex, maps the retired metals onto the new ones, and falls back to Gold', () => {
    expect(ALLOY_METALS.map((m) => m.id)).toEqual(['gold', 'silver', 'black-gold'])
    for (const m of ALLOY_METALS) {
      expect(alloyMetal(m.id)).toBe(m.id)
      expect(alloyMetal(m.label)).toBe(m.id)
      expect(alloyMetal(m.accent.toUpperCase())).toBe(m.id)
    }
    expect(alloyMetal('Copper')).toBe('gold')
    expect(alloyMetal('brass')).toBe('silver')
    expect(alloyMetal('#94A0AD')).toBe('black-gold')
    expect(alloyMetal(null)).toBe('gold')
    expect(alloyMetal('#123456')).toBe('gold')
  })

  it('carries none of the private original\'s names, products, words or pictures', () => {
    for (const f of KIT_FILES) {
      // Comments, import lines and code identifiers that point at the shared forge components are code, not content.
      const src = read(f).replace(/^\s*(\/\/|\*|\/\*).*$/gm, '').replace(/^import .*$/gm, '').replace(/from '[^']*'/g, '').replace(/\b\w*(COPPER_ARMORY|CopperArmory|copperArmory)\w*\b/g, '').replace(/'\[data-house-theme="copper-armory"\]'/g, '')
      expect(src, f).not.toMatch(/Conscious|Armory|Emmanuel|consciouscopperarmory|logo-mark|finger-map|ankh|It's a RING|eagle/i)
      expect(src, f).not.toContain('/sites/copper-armory/')
    }
  })

  it('writes eleven email-safe letters in Night and Day for every metal', () => {
    expect(ALLOY_EMAIL_TYPES).toHaveLength(11)
    const brand = { name: 'Your Space name', postalLine: '1 Main St', siteUrl: 'https://yourspace.example', unsubscribeUrl: 'https://yourspace.example/u' }
    for (const m of ALLOY_METALS) for (const mode of ['night', 'day'] as const) for (const type of ALLOY_EMAIL_TYPES) {
      const mail = alloyKitEmail(type, mode, m.id, brand)
      expect(mail.html).not.toContain('var(--')
      expect(mail.html).toContain(mode === 'night' ? alloyMetalInks(m.id).night : alloyMetalInks(m.id).day)
      expect(mail.subject.length).toBeGreaterThan(3)
    }
  })

  it('draws six Spotlight looks for its own Space, and a member Spotlight can never store one', () => {
    expect(spaceLooksFor('alloy').map((l) => l.look)).toEqual(['stack', 'card-wall', 'story', 'calendar-first', 'shop-front', 'profile'])
    expect(spaceLayoutId('alloy', 'story')).toBe('alloy-kit:story')
    expect(asSpotlightLayoutId('alloy-kit:stack')).toBeNull()
  })

  it('has its own editable starter site in the Alloy editor theme, on its own sample art and with no fixed prices or dates', async () => {
    const kit = await loadKit('alloy-general')
    expect(kit?.theme).toBe('Alloy')
    expect(kit!.pages.map((p) => p.slug)).toEqual(expect.arrayContaining(['home', 'shop', 'about', 'questions', 'join']))
    const json = JSON.stringify(kit)
    for (const img of json.match(/"image":"[^"]+"/g) ?? []) expect(img).toMatch(/\/sites\/alloy\/samples\//)
    expect(json).not.toMatch(/\$\d|\b20\d\d\b/)
  })

  it('dresses any page past the kit in the study\'s sheet, its register and its metal', () => {
    expect(skinCss({ theme: 'alloy', season: 'summer' as never, alloy: { mode: 'night', metal: 'silver' } })).toContain('[data-house-theme="alloy"][data-ca-metal="silver"]')
  })
})
