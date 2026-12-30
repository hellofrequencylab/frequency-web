import { expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

it('serves the empty renderer to anyone, with its own locked-down policy and no Frequency map', async () => {
  const { GET } = await import('./route')
  const res = await GET()
  expect(res.status).toBe(200)
  expect(res.headers.get('Content-Type')).toContain('text/html')
  expect(res.headers.get('Cache-Control')).toContain('public')
  const html = await res.text()
  expect(html).toContain("default-src 'none'")
  expect(html).toContain('ownMapReady')
  expect(html).not.toContain('/*own:')
})
