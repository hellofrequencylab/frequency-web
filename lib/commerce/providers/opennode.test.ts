import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { hashedOrderOk } from './opennode'

// OpenNode signs a charge webhook with hashed_order = HMAC-SHA256(API key, charge id), hex (LIVE-4985).

const key = 'opennode-key-fixture'
const id = 'charge-fixture-123'
const good = createHmac('sha256', key).update(id).digest('hex')

describe('hashedOrderOk', () => {
  it('accepts the signature OpenNode computes', () => {
    expect(hashedOrderOk(key, id, good)).toBe(true)
    expect(hashedOrderOk(key, id, good.toUpperCase())).toBe(true)
  })

  it('refuses another key, another charge, or a malformed value', () => {
    expect(hashedOrderOk('another-key', id, good)).toBe(false)
    expect(hashedOrderOk(key, 'charge-other', good)).toBe(false)
    expect(hashedOrderOk(key, id, good.slice(0, 63))).toBe(false)
    expect(hashedOrderOk(key, id, '')).toBe(false)
    expect(hashedOrderOk('', id, good)).toBe(false)
  })
})
