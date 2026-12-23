import { beforeEach, describe, expect, it, vi } from 'vitest'

// Page audio and video must live where a signed-out visitor can read them, and a recording must not.
const SPACE = 'aaaaaaaa-0000-4000-a000-00000000000a'
const s = vi.hoisted(() => ({ stored: [] as string[], tickets: [] as string[], rows: [] as Record<string, unknown>[], duplicate: null as null | { id: string; url: string; title: string } }))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async () => { s.stored.push(bucket); return { error: null } },
        remove: async () => ({ error: null }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://s.test/storage/v1/object/public/${bucket}/${path}` } }),
        createSignedUploadUrl: async (path: string) => { s.tickets.push(bucket); return { data: { path, token: 't' }, error: null } },
      }),
    },
  }),
}))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'p1' }) }))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async () => ({ id: SPACE }),
  getSpaceById: async () => ({ id: SPACE, type: 'business', plan: 'free' }),
}))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: true }) }))
vi.mock('@/lib/library/store', () => ({
  insertSpaceLibraryImage: async (row: Record<string, unknown>) => { s.rows.push(row); return 'asset-1' },
  findLibraryAssetBySha256: async () => s.duplicate,
  listLibraryAssetBytesPage: async () => [],
}))

import { startRecordingUpload, uploadToLoom } from './loom-field-actions'

const form = (name: string, type: string) => {
  const fd = new FormData()
  fd.set('file', new File([new Uint8Array([1, 2, 3])], name, { type }))
  return fd
}

beforeEach(() => { s.stored = []; s.tickets = []; s.rows = []; s.duplicate = null })

describe('page media is public, recordings are not', () => {
  it.each([['song.mp3', 'audio/mpeg'], ['clip.mp4', 'video/mp4']])('%s goes to page-media and the page keeps that address', async (name, type) => {
    const res = await uploadToLoom('studio', form(name, type))
    expect(res).toMatchObject({ id: 'asset-1', url: expect.stringContaining('/object/public/page-media/') })
    expect(s.stored).toEqual(['page-media'])
    expect(s.rows[0].storageBucket).toBe('page-media')
  })

  it('an image still goes to library-media', async () => {
    await uploadToLoom('studio', form('a.png', 'image/png'))
    expect(s.stored).toEqual(['library-media'])
  })

  it('a recording upload stays in the private bucket', async () => {
    expect((await startRecordingUpload('studio', { name: 'e.mp3', type: 'audio/mpeg', size: 9 })).ok).toBe(true)
    expect(s.tickets).toEqual(['recordings-media'])
  })

  it('the same bytes filed as a recording are not reused: their address does not play on a page', async () => {
    s.duplicate = { id: 'rec', url: 'https://s.test/storage/v1/object/public/recordings-media/a.mp3', title: 'a' }
    expect(await uploadToLoom('studio', form('a.mp3', 'audio/mpeg'))).toMatchObject({ id: 'asset-1' })
    s.duplicate = { id: 'page', url: 'https://s.test/storage/v1/object/public/page-media/a.mp3', title: 'a' }
    expect(await uploadToLoom('studio', form('a.mp3', 'audio/mpeg'))).toMatchObject({ id: 'page' })
    expect(s.stored).toEqual(['page-media'])
  })
})
