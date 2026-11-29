import { describe, expect, it } from 'vitest'
import { PERSONAL_SEND_MAX, isBulkSend } from './bulk-send'

describe('when a 1:1 send is bulk (EMAIL-073)', () => {
  it('a handful is personal, one more is bulk', () => {
    expect(isBulkSend(1)).toBe(false)
    expect(isBulkSend(PERSONAL_SEND_MAX)).toBe(false)
    expect(isBulkSend(PERSONAL_SEND_MAX + 1)).toBe(true)
    expect(isBulkSend(500)).toBe(true)
  })
})
