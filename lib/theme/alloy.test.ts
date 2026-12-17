import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ALLOY_METALS, ALLOY_METAL_CSS, alloyMetal, alloyMetalInks } from '@/lib/theme/alloy'
import { ALLOY_EMAIL_TYPES, alloyKitEmail } from '@/lib/theme/alloy-kit-email'
import { ALLOY_CSS, ALLOY_KIT_CSS } from '@/components/sites/alloy-css'
import { contrastRatio } from '@/lib/spaces/accent'
import { themeEditor } from '@/lib/themes/editor-dials'
import { SITE_THEMES, isPrivateTheme, mayWearTheme, readSiteStyle, siteDials } from '@/lib/theme/site-style'
import { isThemeFeatureId } from '@/lib/themes/theme-feature-data'
import { asSpotlightLayoutId, spaceLayoutId, spaceLooksFor } from '@/lib/spotlight/layouts'
import { THEME_LIBRARY } from '@/lib/themes/library'
import { loadKit } from '@/lib/sites/kits/registry'
import { skinCss } from '@/components/sites/site-chrome'

// ALLOY (LIVE-4291): a public theme on the shared `--ca-*` kit, under its own root with a metal dial, carrying none of the
// private theme's names, words or photographs. Released to every Space with its library entry (LIVE-4293); redrawn as the
// forge at night with Gold, Silver, Black gold and Rose gold, one per site, dark only (LIVE-4490).

const read = (f: string) => readFileSync(f, 'utf8')
const KIT_FILES = ['lib/theme/alloy.ts', 'lib/theme/alloy-kit-email.ts', 'components/sites/alloy-css.ts', 'components/sites/alloy-kit.tsx', 'components/sites/alloy-pages.ts', 'components/sites/alloy-site.tsx', 'components/sites/alloy-public.tsx', 'lib/spotlight/alloy-space-page.ts', 'components/spotlight/alloy-kit-layouts.tsx', 'components/sites/editor/alloy-site-preview.tsx', 'lib/sites/kits/alloy-site.ts']

describe('Alloy', () => {
  it('is released: public, any Space may wear it, in the pickers and the library, and never on the Own This Theme list', () => {
    expect(isPrivateTheme('alloy')).toBe(false)
    expect(mayWearTheme('alloy', 'someone-else', 'new-world')).toBe(true)
    expect(SITE_THEMES.some((t) => t.id === 'alloy')).toBe(true)
    expect(THEME_LIBRARY.some((t) => t.id === 'alloy')).toBe(true)
    expect(isThemeFeatureId('alloy')).toBe(true)
    expect(read('lib/theme/exclusive-sale.ts')).not.toContain("'alloy'")
  })

  it('is the forge under its own root: every ground, face and metal restated after the kit\'s sheet, never copper', () => {
    expect(ALLOY_KIT_CSS).not.toContain('data-house-theme="copper-armory"')
    for (const metal of ['silver', 'black-gold', 'rose-gold']) expect(ALLOY_KIT_CSS).toContain(`[data-house-theme="alloy"][data-ca-metal="${metal}"]`)
    expect(ALLOY_KIT_CSS).not.toContain('data-ca-metal="gold"')
    for (const token of ['--ca-forge-900', '--ca-cream-100', '--ca-copper-400', '--ca-grad-copper', '--ca-text-on-copper', '--ca-font-display', '--ca-font-body', '--ca-grad-ember-glow', '--al-font-title']) expect(ALLOY_METAL_CSS).toContain(token + ':')
    expect(ALLOY_METAL_CSS).toContain("'Cinzel Decorative'")
    expect(ALLOY_METAL_CSS).not.toMatch(/#c98663|#bd7654|Oswald/i)
  })

  it('is dark only: no Day rule in either sheet, and no Day register to pick', () => {
    for (const css of [ALLOY_KIT_CSS, ALLOY_CSS]) expect(css).not.toContain('data-ca-mode="day"')
    expect(themeEditor('alloy').dials.some((d) => d.id === 'register')).toBe(false)
    expect(siteDials(readSiteStyle({ siteStyle: { theme: 'alloy' } }), themeEditor('alloy').own).register).not.toBe('day')
  })

  it('every metal\'s ink reads on its plate and its line on the iron (AA)', () => {
    for (const m of ALLOY_METALS) {
      const inks = alloyMetalInks(m.id)
      for (const stop of inks.plateGradient.match(/#[0-9a-f]{6}/g) ?? []) expect(contrastRatio(inks.on, stop), `${m.id} ${stop}`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(inks.ink, inks.forge[3]), m.id).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(inks.bone[3], inks.forge[3]), m.id).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(m.text, '#ffffff'), m.id).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('reads the metal from the accent dial by id, label or hex, maps the retired picks onto the new ones, and falls back to Gold', () => {
    expect(ALLOY_METALS.map((m) => m.id)).toEqual(['gold', 'silver', 'black-gold', 'rose-gold'])
    for (const m of ALLOY_METALS) {
      expect(alloyMetal(m.id)).toBe(m.id)
      expect(alloyMetal(m.label)).toBe(m.id)
      expect(alloyMetal(m.accent.toUpperCase())).toBe(m.id)
    }
    expect(alloyMetal('Copper')).toBe('gold')
    expect(alloyMetal('brass')).toBe('silver')
    expect(alloyMetal('#94A0AD')).toBe('black-gold')
    expect(alloyMetal('#d4b154')).toBe('gold')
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

  it('writes eleven email-safe dark letters for every metal', () => {
    expect(ALLOY_EMAIL_TYPES).toHaveLength(11)
    const brand = { name: 'Your Space name', postalLine: '1 Main St', siteUrl: 'https://yourspace.example', unsubscribeUrl: 'https://yourspace.example/u' }
    for (const m of ALLOY_METALS) for (const type of ALLOY_EMAIL_TYPES) {
      const mail = alloyKitEmail(type, m.id, brand)
      expect(mail.html).not.toContain('var(--')
      expect(mail.html).toContain(alloyMetalInks(m.id).ink)
      expect(mail.subject.length).toBeGreaterThan(3)
    }
  })

  it('draws six Spotlight looks for its own Space, and a member Spotlight can never store one', () => {
    expect(spaceLooksFor('alloy').map((l) => l.look)).toEqual(['stack', 'card-wall', 'story', 'calendar-first', 'shop-front', 'profile'])
    expect(spaceLayoutId('alloy', 'story')).toBe('alloy-kit:story')
    expect(asSpotlightLayoutId('alloy-kit:stack')).toBeNull()
  })

  it('has its own editable starter site with its sales pages, on its own sample art and with no fixed prices or dates', async () => {
    const kit = await loadKit('alloy-general')
    expect(kit?.theme).toBe('Alloy')
    expect(kit!.pages.map((p) => p.slug)).toEqual(expect.arrayContaining(['home', 'shop', 'launch', 'gift-cards', 'services', 'program', 'membership', 'give', 'about', 'questions', 'join']))
    const json = JSON.stringify(kit)
    for (const img of json.match(/"image":"[^"]+"/g) ?? []) expect(img).toMatch(/\/sites\/alloy\/(samples|textures)\//)
    expect(json).not.toMatch(/\$\d|\b20\d\d\b/)
  })

  it('dresses any page past the kit in the forge and its metal', () => {
    expect(skinCss({ theme: 'alloy', season: 'summer' as never, alloy: { metal: 'silver' } })).toContain('[data-house-theme="alloy"][data-ca-metal="silver"]')
  })
})
