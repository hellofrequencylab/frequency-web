import { describe, expect, it } from 'vitest'
import { checkDripDraft, dripEditKeys, dripStepDraft, dripStepTemplate } from './drip-check'
import { dripMergeValues } from './drip-merge'

const STEP = {
  step_order: 1,
  subject: 'your {{event_name}}',
  body: "Hey {{first_name}}, {{personal_line}}\n\nI'm Daniel, a neighbor here in North County.\n\nWant to come check out the beta? {{claim_link}}\n\nDaniel Tyack\nFounder, Frequency",
}
const values = (ctx: Record<string, string>, contactName: string | null = null) =>
  dripMergeValues({ contactName, personalLine: 'I came across your Sound Bath in Vista.', context: ctx, callLink: 'https://frequencylocal.com/spaces/hq/book' })

describe('drip-check', () => {
  it('keeps the link fields as tokens for the runner to shorten, and passes a good note', () => {
    const draft = dripStepDraft(STEP, values({ first_name: 'Elise', event_name: 'Sound Bath', claim_link: 'https://frequencylocal.com/events/claim/abcdefgh' }))
    expect(draft.body).toContain('{{claim_link}}')
    expect(draft.body.startsWith('Hey Elise, I came across')).toBe(true)
    expect(checkDripDraft(draft, { to: 'elise@fernacupuncture.com', frequencyVoice: true }).blocks).toEqual([])
  })

  it('never greets a business word: the merge falls back to "there"', () => {
    const draft = dripStepDraft(STEP, values({ name: 'Oceanside Museum of Art', event_name: 'Art Night', claim_link: 'https://x.test/events/claim/abcdefgh' }))
    expect(draft.body.startsWith('Hey there,')).toBe(true)
  })

  it('holds a draft with a stray label until it is fixed', () => {
    const bad = { subject: 'hello', body: STEP.body.replace('{{personal_line}}', 'Found by FlowWeb (hunt: Venues).').replace('{{first_name}}', 'Duck') }
    const res = checkDripDraft(bad, { to: 'kenna@duckfootbeer.com', orgName: 'Duck Foot Brewing Leucadia', frequencyVoice: true })
    expect(res.blocks.map((b) => b.rule)).toEqual(expect.arrayContaining(['internal', 'name']))
  })

  it("uses one person's fixed copy of a step, never anyone else's", () => {
    const keys = dripEditKeys(1)
    expect(dripStepTemplate(STEP, { [keys.subject]: 'hi', [keys.body]: 'Hey Ann' })).toEqual({ subject: 'hi', body: 'Hey Ann' })
    expect(dripStepTemplate(STEP, {})).toEqual({ subject: STEP.subject, body: STEP.body })
  })
})
