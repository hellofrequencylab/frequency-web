import { describe, expect, it } from 'vitest'
import { createSpaceHref } from '@/lib/create-space/href'
import { renderToStaticMarkup } from 'react-dom/server'
import { FrequencyThemeKit, THEME_KIT_PAGE_IDS } from '@/components/frequency/site/pages/themes/frequency-theme-kit'
import { THEME_TOOLS } from '@/lib/themes/library'

describe('the theme kit page', () => {
  it('covers every offered theme except Midnight, which keeps its own page (Default is retired, LIVE-2121)', () => {
    expect(THEME_KIT_PAGE_IDS).toEqual(['bold', 'wildheart', 'network-kit', 'temple-kit', 'designer', 'craftsman', 'travel', 'cowork', 'boutique', 'celestial', 'alloy'])
  })

  it.each(THEME_KIT_PAGE_IDS)('draws %s with every tool, thirteen kits, no em dash and no inline colour', (id) => {
    const html = renderToStaticMarkup(<FrequencyThemeKit theme={id} />)
    for (const t of THEME_TOOLS) expect(html).toContain(t.name.replace(/&/g, '&amp;'))
    // The Network and Temple Theme Kits list their thirteen starter kits in the editor's kit library (their own index);
    // this generic page lists none, and each kit has a hand-built page of its own.
    // Travel (LIVE-3245) has one kit, its twelve pages; Craftsman (LIVE-4332) one kit, its six Workshop pages; Co-Work (LIVE-4286) one, its six; Boutique (LIVE-4282) one, its ten; Celestial (LIVE-4343) one, its five; Alloy (LIVE-4293) one, its four.
    const kits = id === 'network-kit' || id === 'temple-kit' ? 0 : id === 'travel' || id === 'celestial' || id === 'craftsman' || id === 'cowork' || id === 'alloy' || id === 'boutique' ? 1 : 13
    // Kit cards are plain cards (LIVE-4203): one start button under the grid, never one link per card.
    const kitSection = html.slice(html.indexOf('id="kits"'), html.indexOf('</section>', html.indexOf('id="kits"')))
    expect(kitSection.match(/class="tg-card"/g)?.length ?? 0).toBe(kits)
    expect(kitSection.match(/<a /g)?.length ?? 0).toBe(kits > 0 ? 1 : 0)
    expect(html).not.toContain('Start with this kit')
    // Every way in opens /create-a-space, on this kit when the builder can preview it (?kit=).
    const start = createSpaceHref(id)
    expect(html).toContain(start)
    expect(html).not.toContain('/spaces/new')
    expect(html.split(`href="${start}"`).length - 1).toBeGreaterThanOrEqual(1)
    expect(html).not.toMatch(/—/)
    expect(html).not.toMatch(/#[0-9a-fA-F]{6}/)
  })

  it('says the Space page keeps the Frequency frame', () => {
    expect(renderToStaticMarkup(<FrequencyThemeKit theme="temple-kit" />)).toContain('Frequency page people know')
  })
})
