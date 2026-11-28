import { describe, expect, it } from 'vitest'
import { purchaseConversionFromSession, trialStartFromSession } from './purchase'

// SCAN-1366: a Space plan trial completes with nothing paid, so it gets its own event.
describe('trialStartFromSession', () => {
  const trial = { id: 'cs_t1', payment_status: 'no_payment_required', metadata: { kind: 'space_plan', plan: 'business', owner_id: 'p1' } }
  it('counts a Space plan session with nothing due as a trial start', () => {
    expect(trialStartFromSession(trial)).toEqual({
      event: 'commerce.trial_started',
      props: { kind: 'space_plan', transaction_id: 'cs_t1', plan: 'business' },
      actorProfileId: 'p1',
      idempotencyKey: 'commerce.trial_started:cs_t1',
    })
    expect(purchaseConversionFromSession(trial)).toBeNull()
  })
  it('ignores a paid session, another kind, and a session with no id', () => {
    expect(trialStartFromSession({ ...trial, payment_status: 'paid' })).toBeNull()
    expect(trialStartFromSession({ ...trial, metadata: { kind: 'ticket' } })).toBeNull()
    expect(trialStartFromSession({ ...trial, id: null })).toBeNull()
  })
})
