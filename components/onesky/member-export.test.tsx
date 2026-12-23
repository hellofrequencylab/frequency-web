// @vitest-environment jsdom
// The member's own export, pressed on the real explorer: the two files a member can save are read back
// and compared with what the reading says. The person is invented.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildBirthRecord } from '@/lib/astrology/birth-input'
import { computeBirthSky } from '@/lib/astrology/chart'
import { parseBirthSky } from '@/lib/astrology/sky-data'
import { oneskyReading } from '@/lib/onesky/reading'
import { OneskyExplorer } from './onesky-explorer'

const DATE = '1985-06-15'
const built = buildBirthRecord({ date: DATE, time: '10:30', place: { label: 'New York', lat: 40.7128, lng: -74.006 } })
if ('error' in built) throw new Error(built.error)
const timed = oneskyReading(DATE, parseBirthSky(built.record.birth_sky))!
const dateOnly = oneskyReading(DATE, computeBirthSky({ date: DATE }))!

let host: HTMLElement
let root: Root
let files: Blob[]
let names: string[]

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  files = []
  names = []
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => (files.push(b as Blob), 'blob:local'))
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download) })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

function open(reading: typeof timed) {
  act(() => root.render(<OneskyExplorer reading={reading} />))
  const details = [...host.querySelectorAll('details')].find((d) => d.textContent?.startsWith('Save a personal report'))!
  act(() => {
    details.open = true
    details.dispatchEvent(new Event('toggle'))
  })
}
async function press(label: RegExp) {
  const button = [...host.querySelectorAll('button')].find((b) => label.test(b.textContent ?? ''))!
  act(() => button.click())
  return files.at(-1)!.text()
}
const section = (text: string, title: string) => {
  const from = text.indexOf(title + '\n')
  expect(from, title).toBeGreaterThan(-1)
  return text.slice(from)
}

describe('a member saves their own chart', () => {
  it.each([[/Download report/, 'OneSky-reading.md'], [/^Download text$/, 'OneSky-report.txt']])(
    '%s carries all four systems with the values on screen', async (button, name) => {
      open(timed)
      const text = await press(button)
      expect(names).toEqual([name])
      const sky = section(text, 'Astrology')
      for (const p of timed.wheel!.planets) expect(sky).toContain(p.name + ' · ' + p.sign)
      expect(sky.match(/House \d+ · [A-Z][a-z]+$/gm)).toHaveLength(12)
      const hd = section(text, 'Human Design')
      for (const v of [timed.hd!.type, timed.hd!.strategy, timed.hd!.authority, timed.hd!.profile, timed.hd!.definition]) expect(hd).toContain(v)
      for (const c of timed.hd!.channels) expect(hd).toContain(c)
      const numbers = section(text, 'Numerology')
      expect(numbers).toContain('Life Path · ' + timed.numbers.lifePath)
      expect(numbers.match(/Stage \d/g)).toHaveLength(4)
      expect(section(text, 'Chinese zodiac')).toContain('1985 · Yin · Wood · Ox')
    })

  it('neither file holds the birth date, time or city', async () => {
    open(timed)
    for (const button of [/Download report/, /^Download text$/]) {
      expect(await press(button)).not.toMatch(/1985-06-15|June 15|10:30|New York|40\.71|74\.00/)
    }
  })

  it('without a birth time both files say what is missing instead of guessing', async () => {
    open(dateOnly)
    const full = await press(/Download report/)
    expect(full).toContain('A birth time and city are needed to calculate this chart.')
    expect(full).not.toMatch(/House \d|°/)
    const text = await press(/^Download text$/)
    expect(text).not.toContain('Human Design')
    for (const title of ['Astrology', 'Numerology', 'Chinese zodiac']) section(text, title)
  })

  it('a system the member leaves out stays out of the text file', async () => {
    open(timed)
    const box = [...host.querySelectorAll('label')].find((l) => l.textContent?.trim() === 'Numerology')!.querySelector('input')!
    act(() => box.click())
    const text = await press(/^Download text$/)
    expect(text).not.toContain('Life Path · ')
    section(text, 'Chinese zodiac')
  })
})
