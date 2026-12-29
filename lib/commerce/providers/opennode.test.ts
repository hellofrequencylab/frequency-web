import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { verifyOpenNodeSignature } from './opennode'

// OpenNode signs a charge webhook with hashed_order = HMAC-SHA256(API key, charge id), hex (LIVE-4985).

const key = 'opennode-key-fixture'
const id = 'charge-fixture-123'
const good = createHmac('sha256', key).update(id).digest('hex')

describe('verifyOpenNodeSignature', () => {
  it('accepts the signature OpenNode computes', () => {
    expect(verifyOpenNodeSignature(key, id, good)).toBe(true)
    expect(verifyOpenNodeSignature(key, id, good.toUpperCase())).toBe(true)
  })

  it('refuses another key, another charge, or a malformed value', () => {
    expect(verifyOpenNodeSignature('another-key', id, good)).toBe(false)
    expect(verifyOpenNodeSignature(key, 'charge-other', good)).toBe(false)
    expect(verifyOpenNodeSignature(key, id, good.slice(0, 63))).toBe(false)
    expect(verifyOpenNodeSignature(key, id, '')).toBe(false)
    expect(verifyOpenNodeSignature('', id, good)).toBe(false)
  })
})
