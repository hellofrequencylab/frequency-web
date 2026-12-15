import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import nextConfig from '../../next.config'

type Redirect = { source: string; destination: string; permanent?: boolean; has?: { type: string; value: string }[] }

async function redirects(): Promise<Redirect[]> {
  const fn = nextConfig.redirects
  if (typeof fn !== 'function') return []
  return (await fn.call(nextConfig)) as Redirect[]
}

describe('the legacy root Open Graph image URL', () => {
  it('permanently forwards the extensionless address to the current image file', async () => {
    const matches = (await redirects()).filter((rule) => rule.source === '/opengraph-image')
    expect(matches).toEqual([
      { source: '/opengraph-image', has: [{ type: 'host', value: '(?:www\\.)?frequencylocal\\.com' }], destination: '/opengraph-image.jpg', permanent: true },
    ])
    expect(existsSync('app/opengraph-image.jpg')).toBe(true)
    const image = readFileSync('app/opengraph-image.jpg')
    expect(image.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]))
  })

  it("applies to Frequency's own host only, never to a member website, which serves its own card at the same path", async () => {
    const [rule] = (await redirects()).filter((r) => r.source === '/opengraph-image')
    const host = new RegExp(`^${rule!.has![0]!.value}$`)
    expect(host.test('frequencylocal.com')).toBe(true)
    expect(host.test('www.frequencylocal.com')).toBe(true)
    expect(host.test('shearkarma.frequencylocal.com')).toBe(false)
    expect(host.test('shearkarma.com')).toBe(false)
  })
})
