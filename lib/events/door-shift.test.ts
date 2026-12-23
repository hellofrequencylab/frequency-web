import { beforeEach, expect, it, vi } from 'vitest'
import { judgeShift, signDoorShift } from './door-shift'

const EVENT = '00000000-0000-4000-8000-000000000001'
const ME = '00000000-0000-4000-8000-000000000002'
const OPENED = new Date('2026-12-21T18:00:00Z')
let pass = ''
const judge = (runsDoorNow: boolean, scanned: string, extra: Partial<Parameters<typeof judgeShift>[0]> = {}) =>
  judgeShift({ runsDoorNow, shift: pass, eventId: EVENT, profileId: ME, scannedAt: new Date(scanned), now: new Date('2026-12-21T23:00:00Z'), ...extra })

beforeEach(() => {
  vi.stubEnv('TICKET_PASS_SECRET', 'test-only')
  pass = signDoorShift(EVENT, ME, OPENED)
})

it('needs both the shift and the authority now to process a scan', () => {
  expect(judge(true, '2026-12-21T19:00:00Z')).toBe('process')
  expect(judge(false, '2026-12-21T19:00:00Z')).toBe('shift_revoked')
  expect(judge(true, '2026-12-22T07:00:00Z')).toBe('shift_expired')
  expect(judge(false, '2026-12-22T07:00:00Z')).toBe('shift_expired')
  expect(judge(true, '2026-12-21T17:57:00Z')).toBe('process')
  expect(judge(true, '2026-12-21T17:00:00Z')).toBe('shift_expired')
})

it('refuses a missing, forged or borrowed pass whoever sends it', () => {
  for (const runs of [true, false]) {
    expect(judge(runs, '2026-12-21T19:00:00Z', { shift: null })).toBe('refuse')
    expect(judge(runs, '2026-12-21T19:00:00Z', { shift: pass.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')) })).toBe('refuse')
    expect(judge(runs, '2026-12-21T19:00:00Z', { profileId: EVENT })).toBe('refuse')
    expect(judge(runs, '2026-12-21T19:00:00Z', { eventId: ME })).toBe('refuse')
  }
})

it('stops taking scans from someone whose access ended a week after the shift opened', () => {
  expect(judge(false, '2026-12-21T19:00:00Z', { now: new Date('2026-12-29T00:00:00Z') })).toBe('refuse')
  expect(judge(true, '2026-12-21T19:00:00Z', { now: new Date('2026-12-29T00:00:00Z') })).toBe('process')
})
