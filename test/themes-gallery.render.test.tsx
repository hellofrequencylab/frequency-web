import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { FrequencyThemes, themeShowcaseLinks } from '@/components/frequency/site/pages/themes/frequency-themes'
import { THEMES } from '@/components/frequency/site/pages/themes/kit-showcase/data'

const claimed = vi.hoisted(() => ({ ids: new Set<string>() }))
vi.mock('@/lib/theme/exclusives', () => ({ claimedThemeIds: async () => claimed.ids }))

describe('the Theme Kits page', () => {
  beforeEach(() => { claimed.ids = new Set() })

  // Owner 2026-11-19: "Make Sure Mindless and Honey have their full theme kit with all designs. List Honey in the themes, so we have 10."
  // The design's nine, plus Honey and Mindless, Travel (owner 2026-12-10 "every theme kit has all of it's parts", LIVE-3441), Celestial (LIVE-4343), Craftsman (LIVE-4334), Co-Work (LIVE-4287), Boutique (LIVE-4282) and Alloy (LIVE-4294).
  it('has one section per kit, seventeen in all', () => {
    expect(THEMES.map((t: { id: string }) => t.id)).toEqual([
      'new-world', 'network', 'services', 'designer', 'bold', 'temple', 'cyberwitch', 'wildheart', 'nocturne', 'honey', 'mindless', 'travel', 'celestial', 'craftsman', 'cowork', 'boutique', 'alloy',
    ])
  })

  it('sends every main button to the launch or the builder, and See the full kit to the theme page', () => {
    const links = themeShowcaseLinks()
    expect(Object.keys(links.kits)).toHaveLength(17)
    // Every kit is offered in the builder now, so every Use link carries its kit (a kit the builder drops gets use: null).
    for (const k of Object.values(links.kits) as { use: string | null; kit: string | null; page: string | null }[]) {
      expect(k.kit).toBeTruthy()
      expect(k.use).toMatch(/^\/(launch\/start|create-a-space|launch-your-business)/)
      expect(k.use).toContain(`kit=${k.kit}`)
    }
    expect(links.kits.nocturne.page).toBe('/themes/nocturne')
    expect(links.kits.cyberwitch.page).toBe('/themes/cyberwitch')
    expect(links.kits.cyberwitch.use).toContain('kit=cyberwitch')
    expect(links.kits.honey.page).toBe('/themes/free-human')
    expect(links.kits.mindless.page).toBe('/themes/mindless')
    expect(links.kits.travel.page).toBe('/themes/travel')
    expect(links.kits.celestial.page).toBe('/themes/celestial')
    expect(links.kits.craftsman.page).toBe('/themes/craftsman')
    expect(links.kits.cowork.page).toBe('/themes/cowork')
    expect(links.kits.boutique.page).toBe('/themes/boutique')
    expect(links.kits.alloy.page).toBe('/themes/alloy')
    expect(links.plans).toBe('/pricing')
  })

  it('draws every kit, seventeen See the full kit links, and no em dashes', async () => {
    const html = renderToStaticMarkup(await FrequencyThemes())
    expect((html.match(/class="ks-kit"/g) ?? []).length).toBe(17)
    expect((html.match(/See the full kit/g) ?? []).length).toBe(17)
    expect(html).not.toMatch(/—/)
  })

  // LIVE-4201 (owner 2026-12-16: "Once it's claimed, it cannot be used or purchased"): a theme a Space bought outright leaves the page.
  it('drops a claimed theme from the page and from every count', async () => {
    claimed.ids = new Set(['bold', 'cyberwitch'])
    expect(themeShowcaseLinks(claimed.ids).claimed).toEqual(['bold', 'cyberwitch'])
    const html = renderToStaticMarkup(await FrequencyThemes())
    expect((html.match(/class="ks-kit"/g) ?? []).length).toBe(15)
    expect((html.match(/See the full kit/g) ?? []).length).toBe(15)
    expect(html).not.toContain('Dark, graphic and direct')
  })
})
