import { expect, it } from 'vitest'
import { forgetScans, listQueuedScans, queueScan } from './door-queue'

function store(): Storage {
  const m = new Map<string, string>()
  return { get length() { return m.size }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), clear: () => m.clear() }
}
const EVENT = '00000000-0000-4000-8000-000000000001'
const TOKEN = 't' + 'a'.repeat(32) + '.' + 'b'.repeat(22)
const scan = (n: number, token = TOKEN, eventId = EVENT) => ({ id: `00000000-0000-4000-8000-00000000010${n}`, eventId, token, scannedAt: `2026-12-21T19:0${n}:00.000Z`, shift: 'pass' })

it('keeps one entry per ticket per event and lists them oldest first', () => {
  const s = store()
  expect(queueScan(s, scan(2))).toEqual({ kind: 'saved' })
  expect(queueScan(s, scan(3))).toEqual({ kind: 'repeat', at: '2026-12-21T19:02:00.000Z' })
  queueScan(s, scan(1, 'r' + 'c'.repeat(32) + '.' + 'd'.repeat(22)))
  expect(listQueuedScans(s, EVENT).map((x) => x.scannedAt)).toEqual(['2026-12-21T19:01:00.000Z', '2026-12-21T19:02:00.000Z'])
  forgetScans(s, [scan(2).id])
  expect(listQueuedScans(s)).toHaveLength(1)
})

it('ignores anything that is not a whole scan, and reports a full store as not saved', () => {
  const s = store()
  s.setItem('door-scan:v1:x', '{"id":"x"}')
  s.setItem('door-scan:v1:y', 'not json')
  expect(listQueuedScans(s)).toEqual([])
  const full = { ...store(), setItem: () => { throw new Error('quota') } } as unknown as Storage
  expect(queueScan(full, scan(1))).toEqual({ kind: 'not_saved' })
})
