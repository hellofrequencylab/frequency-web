import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { config } from '@/lib/page-editor/config'
import type { SpaceContentData } from '@/lib/spaces/content-data'
import { monthsAhead, smartData, weeksAhead, weeksInARow, SMART_KIND_IDS, smartType } from '@/lib/infographics/smart'
import { SmartFigure, SMART_BLOCK_TYPES } from './smart-elements'
import { docHasInfographics, infographicsCss } from '@/components/sites/infographics-css'

const NOW = new Date('2027-01-06T12:00:00Z') // a Wednesday
const ev = (startsAt: string, going = 0, capacity: number | null = null) => ({ id: startsAt, slug: startsAt, title: 'Circle night', startsAt, going, capacity })
const space = {
  events: [ev('2027-01-07T19:00:00Z', 8, 12), ev('2027-01-14T19:00:00Z', 5, 12), ev('2027-01-21T19:00:00Z'), ev('2027-02-11T19:00:00Z', 3, 10)],
  community: [{ name: 'Morning walkers', memberCount: 4 }, { name: 'Breathwork', memberCount: 11 }, { name: 'Parents', memberCount: 7 }, { name: 'Empty one', memberCount: 0 }],
} as unknown as SpaceContentData

describe('smart elements (ADR-1739 v2)', () => {
  it('registers six website blocks under Live infographics', () => {
    expect(SMART_BLOCK_TYPES).toEqual(['SmartStreakArc', 'SmartStreakThread', 'SmartLayeredBars', 'SmartPodium', 'SmartOrbit', 'SmartWeave'])
    expect(config.categories?.smart?.components).toEqual(SMART_BLOCK_TYPES)
    for (const type of SMART_BLOCK_TYPES) expect(config.components[type]).toBeTruthy()
  })

  it('counts weeks in a row and seats per month from the calendar, in code', () => {
    const weeks = weeksAhead(space.events!, NOW)
    expect(weeks.slice(0, 4).map((w) => w.on)).toEqual([true, true, true, false])
    expect(weeks[0].label).toBe('This week')
    expect(weeksInARow(weeks)).toBe(3)
    const months = monthsAhead(space.events!, NOW)
    expect(months[0]).toEqual({ label: 'Jan', going: 13, open: 11 })
    expect(months[1]).toEqual({ label: 'Feb', going: 3, open: 7 })
  })

  it('draws the package DOM with every number in the text version and the data table', () => {
    const arc = renderToStaticMarkup(<SmartFigure kind="streakArc" title="Something on every week" note="" space={space} now={NOW} />)
    expect(arc).toContain('class="ig-streak"')
    expect(arc).toContain('<div class="ct"><b>3</b><em>weeks in a row</em></div>')
    expect(arc).toContain('<p class="ig-sr">Something on every week. 3 weeks in a row with something on, from this week.</p>')
    const podium = renderToStaticMarkup(<SmartFigure kind="podium" title="" note="" space={space} now={NOW} />)
    expect(podium).toContain('class="ig-podium"')
    expect(podium.indexOf('Parents')).toBeLessThan(podium.indexOf('Breathwork'))
    expect(podium).not.toContain('Empty one')
    const orbit = renderToStaticMarkup(<SmartFigure kind="orbit" title="" note="" space={space} now={NOW} />)
    expect(orbit).toContain('<b>22</b><em>people in Circles</em>')
    for (const kind of SMART_KIND_IDS) {
      const html = renderToStaticMarkup(<SmartFigure kind={kind} title="T" note="" space={space} now={NOW} />)
      expect(html, kind).toContain('<div class="ig-fig-v" data-el="items" aria-hidden="true">')
      expect(html, kind).toContain('<summary>See the data</summary>')
    }
  })

  it('renders nothing live with nothing real to show, and a note in the editor', () => {
    const empty = { events: [], community: [] } as unknown as SpaceContentData
    for (const kind of SMART_KIND_IDS) {
      expect(smartData(kind, empty, NOW).empty).toBe(true)
      expect(renderToStaticMarkup(<SmartFigure kind={kind} title="T" note="" space={empty} now={NOW} />)).toBe('')
      expect(renderToStaticMarkup(<SmartFigure kind={kind} title="T" note="" space={undefined} now={NOW} />)).toContain('when the page is live')
    }
  })

  it('emits the sheet on a page that holds one, with no literal colour', () => {
    expect(docHasInfographics({ content: [{ type: smartType('weave'), props: {} }] })).toBe(true)
    const css = infographicsCss('Frequency')
    expect(css).toContain('.ig-fig .ig-orbit')
    const smart = css.slice(css.indexOf('.ig-fig .ig-streak{'))
    expect(smart).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i)
  })
})
