import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { calendarSealKey } from '@/lib/calendar-sync/seal'

// SEALED ZOOM TOKENS (BOOK-024). The calendar sync's approach (lib/calendar-sync/seal.ts): AES-256-GCM,
// with the person and the connection id bound in as authenticated data under a Zoom-only label. It shares
// the calendar sync's key (CALENDAR_SYNC_ENCRYPTION_KEY) so an owner sets one secret, not two; the label
// means a calendar ciphertext never opens as a Zoom one, and the other way round. No fallback key: a
// missing key means no connect, never a plaintext write.
//
// PURE except for reading the key from env at call time, so the round trip is unit-tested.

export interface ZoomSealBinding {
  profileId: string
  connectionId: string
}

function aad(binding: ZoomSealBinding): Buffer {
  return Buffer.from(JSON.stringify([1, 'zoom-meetings', 'tokens', binding.profileId, binding.connectionId]))
}

export function zoomSealReady(): boolean {
  return !!calendarSealKey()
}

export function sealZoomTokens(binding: ZoomSealBinding, value: unknown): string | null {
  try {
    const key = calendarSealKey()
    if (!key) return null
    const plain = JSON.stringify(value)
    if (!plain || Buffer.byteLength(plain) > 24_000) return null
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    cipher.setAAD(aad(binding))
    const bytes = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
    return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), bytes.toString('base64url')].join('.')
  } catch {
    return null
  }
}

export function openZoomTokens(binding: ZoomSealBinding, ciphertext: string | null | undefined): unknown {
  try {
    const key = calendarSealKey()
    if (!key || typeof ciphertext !== 'string' || ciphertext.length > 40_000) return null
    const parts = ciphertext.split('.')
    if (parts.length !== 4 || parts[0] !== 'v1' || parts.slice(1).some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) return null
    const iv = Buffer.from(parts[1], 'base64url')
    const tag = Buffer.from(parts[2], 'base64url')
    if (iv.length !== 12 || tag.length !== 16) return null
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAAD(aad(binding))
    decipher.setAuthTag(tag)
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]).toString('utf8'))
  } catch {
    return null
  }
}
