import { describe, it, expect } from 'vitest'
import {
  CENTERS, CENTER_GATES, CHANNELS, GATE_CENTER, gateLine, pairHumanDesign, typeFor,
  type HumanDesignChart, type CenterId,
} from './human-design'

describe('Human Design reference tables', () => {
  it('the wheel anchors land where the Rave Mandala puts them', () => {
    expect(gateLine(302)).toEqual({ gate: 41, line: 1 }) // 2°00' Aquarius
    expect(gateLine(223.25 + 0.01).gate).toBe(1) // 13°15' Scorpio
    expect(gateLine(43.25 + 0.01).gate).toBe(2) // 13°15' Taurus
    expect(gateLine(301.99).gate).toBe(60)
    expect(gateLine(302 + 5.625 - 0.001).line).toBe(6)
  })
  it('every gate sits in exactly one center and every channel joins two centers', () => {
    const all = CENTERS.flatMap((c) => CENTER_GATES[c])
    expect(new Set(all).size).toBe(64)
    expect(CHANNELS).toHaveLength(36)
    for (const [a, b] of CHANNELS) expect(GATE_CENTER[a]).not.toBe(GATE_CENTER[b])
  })
  it('Type follows the motor-to-Throat rule', () => {
    expect(typeFor(new Set(), [])).toBe('Reflector')
    expect(typeFor(new Set<CenterId>(['Sacral', 'Root']), [[3, 60]])).toBe('Generator')
    expect(typeFor(new Set<CenterId>(['Sacral', 'Throat']), [[20, 34]])).toBe('Manifesting Generator')
    expect(typeFor(new Set<CenterId>(['Heart', 'Throat']), [[21, 45]])).toBe('Manifestor')
    expect(typeFor(new Set<CenterId>(['Ajna', 'Throat']), [[17, 62]])).toBe('Projector')
  })
})

const chart = (gates: number[], defined: CenterId[]): HumanDesignChart => ({
  type: 'Generator', strategy: '', authority: '', profile: '1/3', definition: 'Single',
  definedCenters: defined, openCenters: CENTERS.filter((c) => !defined.includes(c)),
  channels: [], gates, incarnationCross: [1, 2, 7, 13], activations: [],
})

describe('pairHumanDesign', () => {
  it('sorts each channel into the four connection kinds', () => {
    const a = chart([20, 34, 1, 8, 59, 2, 14], ['Throat', 'Sacral', 'G'])
    const b = chart([20, 34, 6, 2, 3], ['Throat', 'Sacral'])
    const p = pairHumanDesign(a, b)
    expect(p.companionship).toEqual(['20-34'])
    expect(p.electromagnetic).toEqual(['6-59'])
    expect(p.dominance).toEqual([{ channel: '1-8', holder: 'a' }])
    expect(p.compromise).toEqual([{ channel: '2-14', holder: 'a' }])
    expect(p.conditioning).toEqual([{ center: 'G', definedIn: 'a' }])
    expect(p.bothOpen).toContain('Head')
  })
  it('is symmetric apart from who holds what', () => {
    const a = chart([6, 1, 8], ['G', 'Throat'])
    const b = chart([59], [])
    const ab = pairHumanDesign(a, b)
    const ba = pairHumanDesign(b, a)
    expect(ab.electromagnetic).toEqual(ba.electromagnetic)
    expect(ab.compositeType).toBe(ba.compositeType)
    expect(ab.compositeDefined).toContain('Sacral')
  })
})
