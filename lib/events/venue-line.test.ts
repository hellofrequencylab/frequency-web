import { describe, it, expect } from 'vitest'
import { parseVenueLine } from './venue-line'

describe('parseVenueLine (SCAN-1563)', () => {
  it('reads a line with no street number as the venue name only', () => {
    expect(parseVenueLine('Encinitas Viewpoint Park')).toEqual({
      name: 'Encinitas Viewpoint Park',
      street: null,
      locality: null,
      region: null,
      postalCode: null,
      country: null,
    })
  })

  it('splits a whole address line into name, street, town, region and ZIP', () => {
    expect(parseVenueLine('Project Social, 24040 Camino Del Avion Ste J, Dana Point, CA 92629')).toEqual({
      name: 'Project Social',
      street: '24040 Camino Del Avion Ste J',
      locality: 'Dana Point',
      region: 'CA',
      postalCode: '92629',
      country: 'US',
    })
  })

  it('reads a line with no venue name, and a town joined to the state', () => {
    expect(parseVenueLine('1722 S Coast Hwy, Oceanside CA 92054')).toMatchObject({
      name: null,
      street: '1722 S Coast Hwy',
      locality: 'Oceanside',
      region: 'CA',
      postalCode: '92054',
    })
  })

  it('keeps a suite with the street and reads a stated country', () => {
    expect(parseVenueLine('The Loft, 100 Main St, Suite 200, Vista, California 92084, USA')).toEqual({
      name: 'The Loft',
      street: '100 Main St, Suite 200',
      locality: 'Vista',
      region: 'CA',
      postalCode: '92084',
      country: 'US',
    })
  })

  it('invents no country for a state outside California with no stated country', () => {
    expect(parseVenueLine('12 Pine Rd, Portland, OR 97201')?.country).toBeNull()
  })

  it('is null for an empty line', () => {
    expect(parseVenueLine('  ')).toBeNull()
    expect(parseVenueLine(null)).toBeNull()
  })
})
