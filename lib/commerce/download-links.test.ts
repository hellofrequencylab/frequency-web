import { describe, expect, it, vi } from 'vitest'
import { hasExpiringDownload, signDownloadDeliveries, signDownloadUrl, soldObjectHome, storageObjectFromUrl, DOWNLOAD_LINK_TTL_SECONDS } from './download-links'

const BASE = 'https://proj.supabase.co'

function fakeClient(signed: string | null, copyError: { message: string; statusCode?: string } | null = null) {
  const createSignedUrl = vi.fn(async () => ({ data: signed ? { signedUrl: signed } : null, error: signed ? null : { message: 'nope' } }))
  const copy = vi.fn(async () => ({ data: copyError ? null : { path: 'x' }, error: copyError }))
  const from = vi.fn(() => ({ createSignedUrl, copy }))
  return { client: { storage: { from } } as unknown as Parameters<typeof signDownloadUrl>[0], from, createSignedUrl, copy }
}

describe('storageObjectFromUrl (SCAN-1495)', () => {
  it('reads a public object address in our project', () => {
    expect(storageObjectFromUrl(`${BASE}/storage/v1/object/public/library-media/sp/rec%201.mp3`, BASE)).toEqual({ bucket: 'library-media', path: 'sp/rec 1.mp3' })
  })
  it('reads an already-signed address and drops its token', () => {
    expect(storageObjectFromUrl(`${BASE}/storage/v1/object/sign/files/a/b.pdf?token=x`, BASE)).toEqual({ bucket: 'files', path: 'a/b.pdf' })
  })
  it('leaves outside links alone', () => {
    expect(storageObjectFromUrl('https://www.dropbox.com/s/abc/file.pdf', BASE)).toBeNull()
    expect(storageObjectFromUrl('https://other.supabase.co/storage/v1/object/public/x/y.pdf', BASE)).toBeNull()
    expect(storageObjectFromUrl(`${BASE}/rest/v1/products`, BASE)).toBeNull()
  })
  it('refuses a path that climbs out', () => {
    expect(storageObjectFromUrl(`${BASE}/storage/v1/object/public/x/a%2F..%2Fb`, BASE)).toBeNull()
  })
  it('is null with no base or a bad url', () => {
    expect(storageObjectFromUrl('not a url', BASE)).toBeNull()
    expect(storageObjectFromUrl(`${BASE}/storage/v1/object/public/x/y`, '')).toBeNull()
  })
})

describe('signDownloadUrl (SCAN-1495)', () => {
  it('signs a file in a private bucket for seven days, where it is', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', BASE)
    const { client, from, createSignedUrl, copy } = fakeClient(`${BASE}/storage/v1/object/sign/recordings-media/r.mp3?token=t`)
    const out = await signDownloadUrl(client, `${BASE}/storage/v1/object/public/recordings-media/r.mp3`)
    expect(out).toContain('token=t')
    expect(from).toHaveBeenCalledWith('recordings-media')
    expect(copy).not.toHaveBeenCalled()
    expect(createSignedUrl).toHaveBeenCalledWith('r.mp3', DOWNLOAD_LINK_TTL_SECONDS)
    vi.unstubAllEnvs()
  })
  it('copies a file from a public bucket into a private one and signs the copy (SCAN-1658)', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', BASE)
    const { client, from, createSignedUrl, copy } = fakeClient(`${BASE}/storage/v1/object/sign/recordings-media/sold/page-media/sp/r.mp3?token=t`)
    const out = await signDownloadUrl(client, `${BASE}/storage/v1/object/public/page-media/sp/r.mp3`)
    expect(out).toContain('token=t')
    expect(from).toHaveBeenNthCalledWith(1, 'page-media')
    expect(copy).toHaveBeenCalledWith('sp/r.mp3', 'sold/page-media/sp/r.mp3', { destinationBucket: 'recordings-media' })
    expect(from).toHaveBeenLastCalledWith('recordings-media')
    expect(createSignedUrl).toHaveBeenCalledWith('sold/page-media/sp/r.mp3', DOWNLOAD_LINK_TTL_SECONDS)
    vi.unstubAllEnvs()
  })
  it('signs the copy an earlier hand-over made', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', BASE)
    const { client, from, createSignedUrl } = fakeClient('signed', { message: 'The resource already exists', statusCode: '409' })
    expect(await signDownloadUrl(client, `${BASE}/storage/v1/object/public/library-media/a/cover.png`)).toBe('signed')
    expect(from).toHaveBeenLastCalledWith('library-private')
    expect(createSignedUrl).toHaveBeenCalledWith('sold/library-media/a/cover.png', DOWNLOAD_LINK_TTL_SECONDS)
    vi.unstubAllEnvs()
  })
  it('signs in place and logs when the copy fails, so the buyer still gets the file', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', BASE)
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { client, from, createSignedUrl } = fakeClient('signed', { message: 'boom' })
    expect(await signDownloadUrl(client, `${BASE}/storage/v1/object/public/site-media/g.pdf`)).toBe('signed')
    expect(from).toHaveBeenLastCalledWith('site-media')
    expect(createSignedUrl).toHaveBeenCalledWith('g.pdf', DOWNLOAD_LINK_TTL_SECONDS)
    expect(err).toHaveBeenCalled()
    err.mockRestore()
    vi.unstubAllEnvs()
  })
  it('hands over the stored address when signing fails, so a paying buyer still gets the file', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', BASE)
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { client } = fakeClient(null)
    const stored = `${BASE}/storage/v1/object/public/library-media/r.mp3`
    expect(await signDownloadUrl(client, stored)).toBe(stored)
    expect(err).toHaveBeenCalled()
    err.mockRestore()
    vi.unstubAllEnvs()
  })
  it('never signs an outside link', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', BASE)
    const { client, from } = fakeClient('x')
    expect(await signDownloadUrl(client, 'https://example.com/f.pdf')).toBe('https://example.com/f.pdf')
    expect(from).not.toHaveBeenCalled()
    vi.unstubAllEnvs()
  })
})

describe('soldObjectHome (SCAN-1658)', () => {
  it('sends each file type in a public bucket to the private bucket that takes it', () => {
    expect(soldObjectHome({ bucket: 'site-media', path: 'x/guide.PDF' })).toEqual({ bucket: 'library-files', path: 'sold/site-media/x/guide.PDF', copy: true })
    expect(soldObjectHome({ bucket: 'page-media', path: 'v.mp4' })).toEqual({ bucket: 'recordings-media', path: 'sold/page-media/v.mp4', copy: true })
    expect(soldObjectHome({ bucket: 'library-media', path: 'p.webp' })).toEqual({ bucket: 'library-private', path: 'sold/library-media/p.webp', copy: true })
  })
  it('leaves a private bucket alone and has no home for a type no private bucket takes', () => {
    expect(soldObjectHome({ bucket: 'library-files', path: 'a.pdf' })).toEqual({ bucket: 'library-files', path: 'a.pdf', copy: false })
    expect(soldObjectHome({ bucket: 'site-media', path: 'pack.zip' })).toBeNull()
  })
  it('signs a feed photo in place now that the posts bucket is private (SCAN-1705)', () => {
    expect(soldObjectHome({ bucket: 'posts', path: 'u/p.jpg' })).toEqual({ bucket: 'posts', path: 'u/p.jpg', copy: false })
  })
})

describe('signDownloadDeliveries + hasExpiringDownload (SCAN-1495)', () => {
  it('signs downloads only and says the link expires', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', BASE)
    const signed = `${BASE}/storage/v1/object/sign/b/f.pdf?token=t`
    const { client } = fakeClient(signed)
    const out = await signDownloadDeliveries(client, [
      { title: 'Guide', mode: 'download', url: `${BASE}/storage/v1/object/public/b/f.pdf` },
      { title: 'Course', mode: 'link', url: `${BASE}/storage/v1/object/public/b/f.pdf` },
      { title: 'Card', mode: 'gift_card', codes: [] },
    ])
    expect(out[0].url).toBe(signed)
    expect(out[1].url).toBe(`${BASE}/storage/v1/object/public/b/f.pdf`)
    expect(hasExpiringDownload(out, BASE)).toBe(true)
    expect(hasExpiringDownload([{ title: 'x', mode: 'download', url: 'https://example.com/f.pdf' }], BASE)).toBe(false)
    vi.unstubAllEnvs()
  })
})
