import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import { openPaymentKeys, sealPaymentKeys, type PaymentKeyBinding } from './seal'

// A Space's own gateway keys are sealed at rest (LIVE-4983): no key, no write; a ciphertext opens
// only for the exact Space and gateway it was sealed for.

const binding: PaymentKeyBinding = { spaceId: 'space-1', provider: 'opennode' }
const keys = { apiKey: 'opennode-key-fixture' }

afterEach(() => vi.unstubAllEnvs())

describe('sealPaymentKeys', () => {
  it('round-trips and never stores the plaintext', () => {
    vi.stubEnv('COMMERCE_KEYS_ENCRYPTION_KEY', randomBytes(32).toString('base64'))
    const sealed = sealPaymentKeys(binding, keys)
    expect(sealed).toMatch(/^v1\./)
    expect(sealed).not.toContain('opennode-key-fixture')
    expect(openPaymentKeys(binding, sealed)).toEqual(keys)
  })

  it('refuses to seal without a well-formed 32-byte key', () => {
    vi.stubEnv('COMMERCE_KEYS_ENCRYPTION_KEY', '')
    expect(sealPaymentKeys(binding, keys)).toBeNull()
    vi.stubEnv('COMMERCE_KEYS_ENCRYPTION_KEY', randomBytes(16).toString('base64'))
    expect(sealPaymentKeys(binding, keys)).toBeNull()
  })

  it('does not open for another Space or another gateway', () => {
    vi.stubEnv('COMMERCE_KEYS_ENCRYPTION_KEY', randomBytes(32).toString('base64'))
    const sealed = sealPaymentKeys(binding, keys)
    expect(openPaymentKeys({ spaceId: 'space-2', provider: 'opennode' }, sealed)).toBeNull()
    expect(openPaymentKeys({ spaceId: 'space-1', provider: 'nmi' }, sealed)).toBeNull()
  })
})
