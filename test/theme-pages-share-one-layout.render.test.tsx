import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { FrequencyDesigner } from '@/components/frequency/site/pages/themes/frequency-designer'
import { FrequencyMidnight } from '@/components/frequency/site/pages/themes/frequency-midnight'
import { FrequencyNetwork } from '@/components/frequency/site/pages/themes/frequency-network'
import { FrequencyNewWorld } from '@/components/frequency/site/pages/themes/frequency-new-world'
import { FrequencyTemple } from '@/components/frequency/site/pages/themes/frequency-temple'

// Every Theme Kit page is the Nocturne page's layout (the reference: /themes/nocturne) with its own name, content, colours and pictures.
// Network, Designer and Temple must open the same way (the theme's name large, the buttons left, the preview right, the four surfaces
// joined by a dotted line) and follow its sections in its order.
// The skeleton is the sequence of section ids and screen labels plus every structural class, theme prefix removed.
// What may differ is the picture inside a frame (a Space or Email that has a picture, or is on the way).
const FRAME_ONLY = new Set(['dv', 'bar', 'scr', 'mail', 'soon', 'soon-tx'])

function skeleton(html: string, prefix: string) {
  const sections = [...html.matchAll(/<section[^>]*?(?:id="([^"]*)")?[^>]*?data-screen-label="([^"]*)"/g)].map((m) => `${m[1] ?? ''}|${m[2]}`)
  const classes = [...html.matchAll(/class="([^"]*)"/g)]
    .flatMap((m) => m[1].split(/\s+/))
    .map((c) => (c === prefix ? 'root' : c.replace(new RegExp(`^${prefix}-`), '')))
    .filter((c) => c && !FRAME_ONLY.has(c))
  const counts: Record<string, number> = {}
  for (const c of classes) counts[c] = (counts[c] ?? 0) + 1
  return { sections, counts }
}

describe('theme pages share one layout', () => {
  const net = skeleton(renderToStaticMarkup(<FrequencyNetwork />), 'nf')
  const des = skeleton(renderToStaticMarkup(<FrequencyDesigner />), 'df')
  const tem = skeleton(renderToStaticMarkup(<FrequencyTemple />), 'tf')
  const nw = skeleton(renderToStaticMarkup(<FrequencyNewWorld />), 'nwf')

  const noc = skeleton(renderToStaticMarkup(<FrequencyMidnight />), 'nf')

  it("follows Nocturne's sections in Nocturne's order", () => {
    const labels = (x: { sections: string[] }) => x.sections.map((m) => m.split('|')[1]).filter((l) => !l.startsWith('12 '))
    expect(labels(net)).toEqual(labels(noc))
    expect(labels(des)).toEqual(labels(noc))
    expect(labels(tem)).toEqual(labels(noc))
    expect(labels(nw)).toEqual(labels(noc))
  })

  it('opens like Nocturne: the name large, then the four surfaces joined by a line', () => {
    for (const x of [net, des, tem, nw, noc]) {
      expect(x.counts['name']).toBe(1)
      expect(x.counts['aft']).toBe(1)
      expect(x.counts['tagline']).toBe(1)
      expect(x.counts['cascade']).toBe(1)
      expect(x.counts['thread']).toBe(3)
    }
  })

  it('has the same sections in the same order', () => {
    expect(des.sections).toEqual(net.sections)
    expect(tem.sections).toEqual(net.sections)
    expect(nw.sections).toEqual(net.sections)
    expect(net.sections.length).toBeGreaterThanOrEqual(9)
  })

  it('has the same structural parts, class for class', () => {
    const drop = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([k]) => !['y', 'p', 'ready', 'soon', 'st', 'dk'].includes(k)))
    expect(drop(des.counts)).toEqual(drop(net.counts))
    expect(drop(tem.counts)).toEqual(drop(net.counts))
    // New World has seven kits (not thirteen), eleven emails and six pages, so only the cards and kit tiles and their parts count differently.
    const COUNTED = ['card', 'kit', 'jn', 'cn', 'cz-dev']
    // New World's own parts (BLD-214B, owner ruling 2026-11-29: "Keep the page, add the new parts"). Its hero carries the needs row, and
    // its "Try it on" section gains a kit picker with a Night and Day switch, function chips, four live previews and the Looks row.
    // Those classes are new on New World and on no other theme page, so they are not held to Network's. Every other class still is.
    const NEW_WORLD_PARTS = new Set([
      ...['needs', 'needs-h', 'need', 'lucide', 'lucide-clock', 'lucide-calendar-days', 'lucide-credit-card', 'lucide-send'],
      ...['tryon', 'trybar', 'kitpick', 'daynight', 'kitline', 'fns', 'cap', 'surf', 'tryhd'],
      ...['sf', 'sfv', 'sfv--spot', 'sfv--space', 'sfv--mail', 'sfbar', 'sfbody', 'sfphoto', 'sfdoor', 'sfmark', 'sfname', 'sfline', 'sftabs', 'sfmail'],
      ...['th', 'thx', 'spin', 'pvh', 'pvb', 'pvb--wide', 'lookhd', 'looks', 'look', 'lookpv', 'lookft'],
    ])
    const sameButLists = (o: Record<string, number>) => Object.fromEntries(Object.entries(drop(o)).filter(([k]) => !COUNTED.includes(k)))
    const withoutOwnParts = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([k]) => !NEW_WORLD_PARTS.has(k)))
    expect(withoutOwnParts(sameButLists(nw.counts))).toEqual(sameButLists(net.counts))
    // The new parts are there: one needs row of four, one kit picker, one register switch, four previews and four Looks.
    expect(nw.counts).toMatchObject({ needs: 1, need: 4, kitpick: 1, daynight: 1, sf: 4, looks: 1, look: 4 })
  })

  it('lets you switch the hero preview between Website, Spotlight, Space and Email', () => {
    for (const el of [<FrequencyNetwork key="n" />, <FrequencyDesigner key="d" />, <FrequencyMidnight key="m" />, <FrequencyTemple key="t" />, <FrequencyNewWorld key="w" />]) {
      const html = renderToStaticMarkup(el)
      const hero = html.slice(html.indexOf('data-screen-label="01 Hero"'), html.indexOf('data-screen-label="02'))
      const group = hero.match(/aria-label="Surface"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? ''
      const names = [...group.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => [...`>${m[1]}<`.matchAll(/>([^<]*)</g)].map((t) => t[1]).join('').trim())
      expect(names.length).toBe(4)
      for (const w of ['Website', 'Spotlight', 'Space', 'Email']) expect(names.some((n) => n.startsWith(w))).toBe(true)
    }
  })
})
