import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

// SEALED GATEWAY KEYS (LIVE-4983). A Space's own NMI and OpenNode keys live in
// commerce_payment_accounts.sealed_keys, never in plaintext. Same approach as the calendar tokens
// (lib/calendar-sync/seal.ts): AES-256-GCM under a DEDICATED key (COMMERCE_KEYS_ENCRYPTION_KEY), with
// the Space and provider bound in as authenticated data, so a ciphertext copied to another Space or
// another gateway does not open. No fallback key: a missing key means no connect, never a plaintext write.
//
// PURE except for reading the key from env at call time, so the round trip is unit-tested.

export interface PaymentKeyBinding {
  spaceId: string
  provider: 'nmi' | 'opennode' | 'paypal'
}

/** The 32-byte key, canonical base64. `openssl rand -base64 32` makes one. */
function paymentKeysSealKey(): Buffer | null {
  const encoded = process.env.COMMERCE_KEYS_ENCRYPTION_KEY?.trim()
  if (!encoded || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) return null
  const bytes = Buffer.from(encoded, 'base64')
  return bytes.length === 32 && bytes.toString('base64') === encoded ? bytes : null
}

function aad(binding: PaymentKeyBinding): Buffer {
  return Buffer.from(JSON.stringify([1, 'commerce-payment-keys', binding.spaceId, binding.provider]))
}

export function sealPaymentKeys(binding: PaymentKeyBinding, value: Record<string, string>): string | null {
  try {
    const key = paymentKeysSealKey()
    if (!key) return null
    const plain = JSON.stringify(value)
    if (!plain || Buffer.byteLength(plain) > 8_000) return null
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    cipher.setAAD(aad(binding))
    const bytes = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
    return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), bytes.toString('base64url')].join('.')
  } catch {
    return null
  }
}

export function openPaymentKeys(binding: PaymentKeyBinding, ciphertext: string | null | undefined): Record<string, string> | null {
  try {
    const key = paymentKeysSealKey()
    if (!key || typeof ciphertext !== 'string' || ciphertext.length > 16_000) return null
    const parts = ciphertext.split('.')
    if (parts.length !== 4 || parts[0] !== 'v1' || parts.slice(1).some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) return null
    const iv = Buffer.from(parts[1], 'base64url')
    const tag = Buffer.from(parts[2], 'base64url')
    if (iv.length !== 12 || tag.length !== 16) return null
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAAD(aad(binding))
    decipher.setAuthTag(tag)
    const value: unknown = JSON.parse(Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]).toString('utf8'))
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(value)) if (typeof v === 'string') out[k] = v
    return out
  } catch {
    return null
  }
}
