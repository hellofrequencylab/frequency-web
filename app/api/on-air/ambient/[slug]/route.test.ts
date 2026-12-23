import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ signed: [] as unknown[][], fail: false, caller: { id: 'p1' } as { id: string } | null }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => db.caller }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (path: string, ttl: number) => {
          db.signed.push([bucket, path, ttl])
          return db.fail ? { data: null, error: { message: 'no' } } : { data: { signedUrl: `https://s.test/sign/${bucket}/${path}?token=t` }, error: null }
        },
      }),
    },
  }),
}))

import { AMBIENT_TRACKS, ambientPlaybackSrc } from '@/lib/on-air'
import { GET } from './route'

const ask = (slug: string) => GET(new Request('https://x.test/'), { params: Promise.resolve({ slug }) })

beforeEach(() => { db.signed = []; db.fail = false; db.caller = { id: 'p1' } })

describe('the ambient track door', () => {
  it('signs a link for every listed track, so it plays from a private bucket', async () => {
    for (const { slug } of AMBIENT_TRACKS) {
      expect(ambientPlaybackSrc(slug)).toBe(`/api/on-air/ambient/${slug}`)
      const res = await ask(slug)
      expect(res.status).toBe(302)
      expect(res.headers.get('location')).toBe(`https://s.test/sign/recordings-media/platform/on-air/${slug}.mp3?token=t`)
    }
  })

  it('the remembered redirect always dies before the link it points at', async () => {
    const age = Number(/max-age=(\d+)/.exec((await ask('forest')).headers.get('cache-control') ?? '')?.[1])
    expect(age).toBeGreaterThan(0)
    expect(age).toBeLessThan(db.signed[0][2] as number)
  })

  it('reaches no other file in the bucket: a recording path is refused and never signed', async () => {
    for (const slug of ['../../space-1/paid', 'space-1/paid', 'paid', '', 'constructor']) {
      expect((await ask(slug)).status).toBe(404)
    }
    expect(db.signed).toEqual([])
  })

  it('a signed-out request is refused and nothing is signed', async () => {
    db.caller = null
    expect((await ask('forest')).status).toBe(401)
    expect(db.signed).toEqual([])
  })

  it('a failed signature is an uncached refusal, never the stored address', async () => {
    db.fail = true
    const res = await ask('ocean')
    expect(res.status).toBe(503)
    expect(res.headers.get('location')).toBeNull()
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})
