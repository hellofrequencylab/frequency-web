import { describe, expect, it } from 'vitest'
import { envelopeFromProps } from '@/lib/infographics/envelope'
import { numbersIn, parseInfographicDraft, propsFromEnvelope } from './infographic-draft-core'

const NOTES = 'This year we held 48 gatherings.\n1,200 people came.\nOur fund raised $3,500 of a 5000 goal.'

describe('Vera infographic draft (LIVE-4947, ADR-2048)', () => {
  it('reads the numbers written in the notes', () => {
    expect([...numbersIn(NOTES)].sort((a, b) => a - b)).toEqual([48, 1200, 3500, 5000])
  })

  it('keeps numbers from the notes and empties any number Vera made up', () => {
    const answer = JSON.stringify({ kind: 'stats', title: 'Our year', items: [{ value: 48, unit: '', label: 'gatherings' }, { value: '1,200', label: 'people came' }, { value: 97, unit: '%', label: 'came back' }], source: '', describe: 'Our year in numbers.' })
    const out = parseInfographicDraft(`Here you go: ${answer}`, NOTES)
    expect(out?.cleared).toBe(1)
    expect(out?.env.kind).toBe('stats')
    if (out?.env.kind !== 'stats') throw new Error('kind')
    expect(out.env.items.map((i) => i.value)).toEqual([48, 1200, null])
  })

  it('drops styling and refuses dashes, junk and empty figures', () => {
    const styled = parseInfographicDraft(JSON.stringify({ kind: 'meter', variant: 'segments', color: 'red', items: [{ label: 'Fund', current: 3500, goal: 5000, unit: 'dollars' }] }), NOTES)
    expect(styled?.env.variant).toBe('tide')
    expect(parseInfographicDraft(JSON.stringify({ kind: 'quote', items: [{ text: 'Great \u2014 truly', who: 'Ana' }] }), NOTES)).toBeNull()
    expect(parseInfographicDraft('no json here', NOTES)).toBeNull()
    expect(parseInfographicDraft(JSON.stringify({ kind: 'stats', items: [] }), NOTES)).toBeNull()
    expect(parseInfographicDraft(JSON.stringify({ kind: 'chart', items: [{ value: 48 }] }), NOTES)).toBeNull()
  })

  it('turns the envelope back into editor props that read back the same', () => {
    const out = parseInfographicDraft(JSON.stringify({ kind: 'comparison', columns: ['Free', 'Member'], items: [{ label: 'Gatherings', values: [true, 'Weekly'] }] }), NOTES)!
    const props = propsFromEnvelope(out.env)
    expect(props.columns).toBe('Free\nMember')
    expect(envelopeFromProps('comparison', props)).toEqual(out.env)
    const stats = parseInfographicDraft(JSON.stringify({ kind: 'stats', items: [{ value: 48, label: 'gatherings' }, { value: 7, label: 'made up' }] }), NOTES)!
    expect(envelopeFromProps('stats', propsFromEnvelope(stats.env))).toEqual(stats.env)
  })
})
