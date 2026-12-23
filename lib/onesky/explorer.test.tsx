import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { OneskyExplorer } from '@/components/onesky/onesky-explorer'
import { buildBirthRecord } from '@/lib/astrology/birth-input'
import { parseBirthSky } from '@/lib/astrology/sky-data'
import { oneskyReading } from './reading'

function sample(timed: boolean) {
  const date = '1985-06-15'
  const data = buildBirthRecord({ date, ...(timed && { time: '10:30', place: { label: 'New York', lat: 40.7128, lng: -74.006 } }) })
  if ('error' in data) throw new Error(data.error)
  return oneskyReading(date, parseBirthSky(data.record.birth_sky))!
}

describe('personal chart explorer', () => {
  it('renders the real interactive chart drawings in Energy Matrix and both additional readings in Onesky', () => {
    const reading = sample(true)
    const views = [
      ['Overview', 'Shared themes'], ['Astrology', 'Your birth chart wheel'],
      ['Human Design', 'Your Human Design bodygraph'], ['Numerology', 'Four life stages'],
      ['Chinese zodiac', 'Wood Ox'],
    ] as const
    for (const [name, title] of views) {
      const page = renderToStaticMarkup(<OneskyExplorer reading={reading} initialLens={name} />)
      expect(page).toContain(title)
      expect(page).not.toContain('1985-06-15')
      expect(page).not.toContain('New York')
      expect(page).toContain('Download report')
      if (name === 'Astrology') {
        expect(page).toContain('Four angles and twelve houses')
        expect(page).toContain('Filter by placement')
      }
      if (name === 'Human Design') {
        expect(page).toContain('Nine centers and their gates')
        expect(page).toContain('Explore channels')
        expect(page).toContain('Definition')
      }
    }
  })

  it('asks for a birth time without drawing a guessed Human Design chart', () => {
    const page = renderToStaticMarkup(<OneskyExplorer reading={sample(false)} initialLens="Human Design" />)
    expect(page).toContain('A birth time is needed')
    expect(page).not.toContain('<svg')
  })
})
