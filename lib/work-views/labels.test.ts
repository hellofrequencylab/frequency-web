import { describe, expect, it } from 'vitest'
import { MAX_LABELS, MAX_LABEL_LENGTH, cleanLabels } from './labels'

describe('cleanLabels', () => {
  it('trims, squeezes spaces and drops repeats whatever their case', () => {
    expect(cleanLabels(['  Launch ', 'launch', 'Q1   plan', '', 7])).toEqual(['Launch', 'Q1 plan'])
  })
  it('caps the length of a label and the number kept', () => {
    expect(cleanLabels(['x'.repeat(60)])[0]).toHaveLength(MAX_LABEL_LENGTH)
    expect(cleanLabels(Array.from({ length: 20 }, (_, i) => `l${i}`))).toHaveLength(MAX_LABELS)
  })
  it('gives none for anything that is not a list', () => {
    expect(cleanLabels('launch')).toEqual([])
    expect(cleanLabels(null)).toEqual([])
  })
})
