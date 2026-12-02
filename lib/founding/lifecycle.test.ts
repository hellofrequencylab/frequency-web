import { describe, it, expect } from 'vitest'
import {
  FOUNDING_CUTOFF_MS,
  earnedOffStripe,
  foundingPaidTermsActive,
  foundingRecognized,
  isEarningInvoice,
  isFullRefund,
  isLostChargeback,
  metaWithKeptOnLapse,
  metaWithRevoked,
} from './lifecycle'

// The state table in lifecycle.ts, row by row (LIVE-2740).

describe('foundingRecognized + foundingPaidTermsActive (badge vs paid terms)', () => {
  const rows: [string, { status: string; meta?: unknown }, boolean, boolean][] = [
    ['reserved', { status: 'reserved' }, false, false],
    ['active', { status: 'active' }, true, true],
    ['lapsed through a paid lapse (kept)', { status: 'lapsed', meta: { recognition: { kept_on_lapse_at: 't' } } }, true, false],
    ['lapsed by hand before LIVE-2740 (legacy)', { status: 'lapsed', meta: { lapsed: { by: 'owner' } } }, false, false],
    ['lapsed + revoked', { status: 'lapsed', meta: { recognition: { kept_on_lapse_at: 't', revoked_at: 'r' } } }, false, false],
    ['active but revoked (hand-edited back)', { status: 'active', meta: { recognition: { revoked_at: 'r' } } }, false, false],
  ]
  for (const [name, row, badge, terms] of rows) {
    it(`${name}: badge ${badge}, paid terms ${terms}`, () => {
      expect(foundingRecognized(row)).toBe(badge)
      expect(foundingPaidTermsActive(row)).toBe(terms)
    })
  }
})

describe('meta writes are idempotent and keep other keys', () => {
  it('a second lapse keeps the first instant', () => {
    const once = metaWithKeptOnLapse({ founding_year: { paid_at: 'x' } }, 'a')
    const twice = metaWithKeptOnLapse(once, 'b')
    expect(twice).toEqual({ founding_year: { paid_at: 'x' }, recognition: { kept_on_lapse_at: 'a' } })
  })
  it('a second revocation keeps the first reason and ref', () => {
    const once = metaWithRevoked({}, { atIso: 'a', reason: 'refund', ref: 'ch_1' })
    const twice = metaWithRevoked(once, { atIso: 'b', reason: 'chargeback', ref: 'dp_1' })
    expect(twice).toEqual({ recognition: { revoked_at: 'a', revoked_reason: 'refund', revoked_ref: 'ch_1' } })
  })
})

describe('which Stripe events revoke', () => {
  it('only a FULL refund', () => {
    expect(isFullRefund({ amount: 44100, amountRefunded: 44100, refunded: true })).toBe(true)
    expect(isFullRefund({ amount: 44100, amountRefunded: 44100, refunded: false })).toBe(true)
    expect(isFullRefund({ amount: 44100, amountRefunded: 10000, refunded: false })).toBe(false)
    expect(isFullRefund({ amount: 0, amountRefunded: 0, refunded: true })).toBe(false)
  })
  it('only a LOST chargeback', () => {
    expect(isLostChargeback('lost')).toBe(true)
    for (const s of ['won', 'warning_closed', 'needs_response', 'under_review', null]) expect(isLostChargeback(s)).toBe(false)
  })
  it('only the first invoice of a subscription created before the cutoff', () => {
    const before = FOUNDING_CUTOFF_MS - 1
    expect(isEarningInvoice({ billingReason: 'subscription_create', subscriptionCreatedMs: before })).toBe(true)
    expect(isEarningInvoice({ billingReason: 'subscription_create', subscriptionCreatedMs: FOUNDING_CUTOFF_MS })).toBe(false)
    expect(isEarningInvoice({ billingReason: 'subscription_cycle', subscriptionCreatedMs: before })).toBe(false)
    expect(isEarningInvoice({ billingReason: 'subscription_create', subscriptionCreatedMs: null })).toBe(false)
  })
  it('a row earned off Stripe is out of reach', () => {
    expect(earnedOffStripe({ method: 'cash' })).toBe(true)
    expect(earnedOffStripe({ method: 'comp' })).toBe(true)
    expect(earnedOffStripe({ source: 'owner_grant_2026-10-19' })).toBe(true)
    expect(earnedOffStripe({ founding_year: { method: 'cash' } })).toBe(true)
    expect(earnedOffStripe({ founding_year: { method: 'card' } })).toBe(false)
    expect(earnedOffStripe(null)).toBe(false)
  })
})
