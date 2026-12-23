import { afterEach, expect, it, vi } from 'vitest'
import { checkHandle } from './handle-check'

afterEach(() => vi.unstubAllGlobals())
const answer = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))

it('passes on a real answer', async () => {
  answer({ available: true })
  expect(await checkHandle('maya')).toBe(true)
  answer({ available: false })
  expect(await checkHandle('maya', 'user 1')).toBe(false)
  expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/check-handle?handle=maya&userId=user%201')
})

it('never calls a handle taken because nobody answered', async () => {
  answer({ error: 'Too many requests' }, 429)
  expect(await checkHandle('maya')).toBeNull()
  answer({ available: false }, 503)
  expect(await checkHandle('maya')).toBeNull()
  answer({})
  expect(await checkHandle('maya')).toBeNull()
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
  expect(await checkHandle('maya')).toBeNull()
})
