import { describe, it, expect, afterEach } from 'vitest'
import {
  evaluateSmsGate,
  isInsideQuietHours,
  isSmsProvisioned,
  smsProvider,
  smsSenderRegistration,
  type SmsGateState,
} from './sms'

// ── The pure SMS gate: the only path to allowed (ADR-256) ─────────────────────
// SMS is the hardest-gated channel: registration -> consent -> preference -> quiet
// hours, each denies independently, in that precedence order.

const allClear: SmsGateState = {
  provisioned: true,
  platformEnabled: true,
  consentOptedIn: true,
  prefEnabled: true,
  insideQuietHours: true,
}

describe('evaluateSmsGate — the one path to allowed', () => {
  it('allows only when every gate is clear', () => {
    expect(evaluateSmsGate(allClear)).toEqual({ allowed: true, reason: 'ok', gated: false })
  })
})

describe('evaluateSmsGate — each gate denies independently, in precedence order', () => {
  it('not provisioned blocks first (the legal lock overrides everything)', () => {
    expect(
      evaluateSmsGate({
        provisioned: false,
        platformEnabled: false,
        consentOptedIn: false,
        prefEnabled: false,
        insideQuietHours: false,
      }),
    ).toEqual({ allowed: false, reason: 'not_provisioned', gated: true })
  })

  it('platform switch off blocks (provisioned, but the operator flag is OFF)', () => {
    // The env lock is satisfied, yet the operator sms_enabled flag holds the channel
    // closed — a distinct reason so the pure gate stays testable, ahead of consent/pref.
    expect(evaluateSmsGate({ ...allClear, platformEnabled: false })).toEqual({
      allowed: false,
      reason: 'platform_disabled',
      gated: true,
    })
  })

  it('provisioning still wins over the platform switch (both off → not_provisioned)', () => {
    expect(evaluateSmsGate({ ...allClear, provisioned: false, platformEnabled: false })).toEqual({
      allowed: false,
      reason: 'not_provisioned',
      gated: true,
    })
  })

  it('missing consent blocks (provisioned + platform on, but not opted in)', () => {
    expect(evaluateSmsGate({ ...allClear, consentOptedIn: false })).toEqual({
      allowed: false,
      reason: 'no_consent',
      gated: true,
    })
  })

  it('preference off blocks', () => {
    expect(evaluateSmsGate({ ...allClear, prefEnabled: false })).toEqual({
      allowed: false,
      reason: 'pref_off',
      gated: true,
    })
  })

  it('outside quiet hours blocks', () => {
    expect(evaluateSmsGate({ ...allClear, insideQuietHours: false })).toEqual({
      allowed: false,
      reason: 'quiet_hours',
      gated: true,
    })
  })
})

// ── Quiet hours window math ───────────────────────────────────────────────────
describe('isInsideQuietHours', () => {
  it('a normal same-day window is inclusive-start, exclusive-end', () => {
    expect(isInsideQuietHours(8, 8, 21)).toBe(true) // start is allowed
    expect(isInsideQuietHours(20, 8, 21)).toBe(true)
    expect(isInsideQuietHours(21, 8, 21)).toBe(false) // end is excluded
    expect(isInsideQuietHours(7, 8, 21)).toBe(false)
    expect(isInsideQuietHours(22, 8, 21)).toBe(false)
  })

  it('a zero-width window allows nothing', () => {
    expect(isInsideQuietHours(10, 10, 10)).toBe(false)
  })

  it('a wrap-around window (e.g. 21..8) is the night gap inverse', () => {
    expect(isInsideQuietHours(23, 21, 8)).toBe(true)
    expect(isInsideQuietHours(2, 21, 8)).toBe(true)
    expect(isInsideQuietHours(12, 21, 8)).toBe(false)
  })
})

// ── The env kill-switch — needs ALL four flags ────────────────────────────────
describe('isSmsProvisioned — fail-closed on env', () => {
  const KEYS = [
    'SMS_PROVISIONING_ENABLED',
    'SMS_A2P_BRAND_ID',
    'SMS_A2P_CAMPAIGN_ID',
    'TWILIO_MESSAGING_SERVICE_SID',
    'SMS_TOLLFREE_VERIFICATION_SID',
    'SMS_SENT_ENABLED',
    'SENT_API_KEY',
  ] as const

  const saved: Record<string, string | undefined> = {}
  for (const k of KEYS) saved[k] = process.env[k]

  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k]
      else process.env[k] = saved[k]
    }
  })

  function setAll() {
    delete process.env.SMS_TOLLFREE_VERIFICATION_SID
    delete process.env.SMS_SENT_ENABLED
    delete process.env.SENT_API_KEY
    process.env.SMS_PROVISIONING_ENABLED = 'true'
    process.env.SMS_A2P_BRAND_ID = 'BN123'
    process.env.SMS_A2P_CAMPAIGN_ID = 'CM123'
    process.env.TWILIO_MESSAGING_SERVICE_SID = 'MG123'
  }

  function setTollFree() {
    delete process.env.SMS_A2P_BRAND_ID
    delete process.env.SMS_A2P_CAMPAIGN_ID
    process.env.SMS_PROVISIONING_ENABLED = 'true'
    process.env.SMS_TOLLFREE_VERIFICATION_SID = 'HH123'
    process.env.TWILIO_MESSAGING_SERVICE_SID = 'MG123'
  }

  it('is true only when all four flags are set', () => {
    setAll()
    expect(isSmsProvisioned()).toBe(true)
  })

  it('is true for every envFlag on-value (1 / true / on)', () => {
    for (const on of ['1', 'true', 'TRUE', 'on']) {
      setAll()
      process.env.SMS_PROVISIONING_ENABLED = on
      expect(isSmsProvisioned()).toBe(true)
    }
  })

  it('is false when the master switch is not an envFlag on-value (1 / true / on)', () => {
    for (const off of ['yes', 'enabled', 'false', '0', '']) {
      setAll()
      process.env.SMS_PROVISIONING_ENABLED = off
      expect(isSmsProvisioned()).toBe(false)
    }
  })

  it('is false when any single 10DLC flag is missing', () => {
    for (const missing of KEYS) {
      if (missing === 'SMS_TOLLFREE_VERIFICATION_SID' || missing === 'SMS_SENT_ENABLED' || missing === 'SENT_API_KEY') continue
      setAll()
      delete process.env[missing]
      expect(isSmsProvisioned()).toBe(false)
    }
  })

  // ── Toll-free sender (ADR-1790): one verification id stands in for brand + campaign ──
  it('is true for an approved toll-free verification with no A2P brand or campaign', () => {
    setTollFree()
    expect(smsSenderRegistration()).toBe('toll_free')
    expect(isSmsProvisioned()).toBe(true)
  })

  it('a toll-free sender still needs the switch and the Messaging Service', () => {
    setTollFree()
    delete process.env.TWILIO_MESSAGING_SERVICE_SID
    expect(isSmsProvisioned()).toBe(false)
    setTollFree()
    process.env.SMS_PROVISIONING_ENABLED = '0'
    expect(isSmsProvisioned()).toBe(false)
  })

  // ── Sent (LIVE-4951): the switch swaps the Messaging Service for the Sent API key ──
  it('stays on Twilio until SMS_SENT_ENABLED is on', () => {
    setAll()
    expect(smsProvider()).toBe('twilio')
    process.env.SMS_SENT_ENABLED = '1'
    expect(smsProvider()).toBe('sent')
  })

  it('with Sent, needs the Sent key (not the Messaging Service) plus the registration and switch', () => {
    setAll()
    process.env.SMS_SENT_ENABLED = '1'
    delete process.env.TWILIO_MESSAGING_SERVICE_SID
    expect(isSmsProvisioned()).toBe(false)
    process.env.SENT_API_KEY = 'key_test'
    expect(isSmsProvisioned()).toBe(true)
    delete process.env.SMS_A2P_CAMPAIGN_ID
    expect(isSmsProvisioned()).toBe(false)
    process.env.SMS_A2P_CAMPAIGN_ID = 'CM123'
    process.env.SMS_PROVISIONING_ENABLED = '0'
    expect(isSmsProvisioned()).toBe(false)
  })

  it('names the registration: 10DLC wins when both are set, null when neither is complete', () => {
    setAll()
    expect(smsSenderRegistration()).toBe('a2p_10dlc')
    process.env.SMS_TOLLFREE_VERIFICATION_SID = 'HH123'
    expect(smsSenderRegistration()).toBe('a2p_10dlc')
    delete process.env.SMS_A2P_CAMPAIGN_ID
    expect(smsSenderRegistration()).toBe('toll_free')
    delete process.env.SMS_TOLLFREE_VERIFICATION_SID
    expect(smsSenderRegistration()).toBeNull()
    expect(isSmsProvisioned()).toBe(false)
  })
})
