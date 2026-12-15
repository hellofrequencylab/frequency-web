import { describe, expect, it } from 'vitest'
import { journeyRefundLine, LIVE_REFUND_LINE, SELF_PACED_REFUND_LINE } from './refund-plan'

const live = { format: 'virtual', schedule: 'Thursdays 6pm' }

describe('journeyRefundLine', () => {
  it('lets the host promise win', () => {
    expect(journeyRefundLine({ guarantee: 'Thirty days, no questions.', sold: true, meeting: live })).toBe('Thirty days, no questions.')
  })
  it('says nothing on a free Journey', () => {
    expect(journeyRefundLine({ guarantee: '', sold: false, meeting: live })).toBe('')
  })
  it('keeps a house line', () => {
    expect(journeyRefundLine({ guarantee: '', sold: true, meeting: live, houseLine: 'Through Jan 14.' })).toBe('Through Jan 14.')
  })
  it('gives a live Journey two weeks and a self-paced one 14 days', () => {
    expect(journeyRefundLine({ guarantee: '', sold: true, meeting: null })).toBe(SELF_PACED_REFUND_LINE)
    expect(journeyRefundLine({ guarantee: '', sold: true, meeting: { gathering: live } })).toBe(LIVE_REFUND_LINE)
  })
})
