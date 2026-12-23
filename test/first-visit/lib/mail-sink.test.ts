import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMailSink, isSyntheticAddress } from './mail-sink'

afterEach(() => vi.unstubAllGlobals())

describe('local mail sink', () => {
  it('records without touching the network', () => {
    const network = vi.fn()
    vi.stubGlobal('fetch', network)
    const sink = createMailSink()
    sink.record({ to: 'Guest@example.test', subject: 'Your spot', html: '<p>Hi</p>', from: 'ignored' })
    expect(sink.to('guest@EXAMPLE.test')).toEqual([{ to: 'guest@example.test', subject: 'Your spot', html: '<p>Hi</p>' }])
    expect(network).not.toHaveBeenCalled()
    sink.clear()
    expect(sink.messages).toHaveLength(0)
  })

  it.each(['someone@gmail.com', 'a@example.test.evil.com', 'a@notexample.com', 'a@example.test,b@gmail.com', 'nobody'])(
    'refuses %s',
    (to) => {
      const sink = createMailSink()
      expect(isSyntheticAddress(to)).toBe(false)
      expect(() => sink.record({ to, subject: 'x' })).toThrow(/refused/)
      expect(sink.messages).toHaveLength(0)
    },
  )

  it('refuses a fan-out and an empty subject', () => {
    const sink = createMailSink()
    expect(() => sink.record({ to: ['a@example.test', 'b@example.test'], subject: 'x' })).toThrow(/one recipient/)
    expect(() => sink.record({ to: 'a@example.test', subject: ' ' })).toThrow(/subject/)
    expect(() => sink.record(null)).toThrow(/one recipient/)
  })
})
