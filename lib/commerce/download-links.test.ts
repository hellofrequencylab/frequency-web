import { describe, expect, it, vi } from 'vitest'
import { hasExpiringDownload, signDownloadDeliveries, signDownloadUrl, storageObjectFromUrl, DOWNLOAD_LINK_TTL_SECONDS } from './download-links'

const BASE = 'https://proj.supabase.co'

function fakeClient(signed: string | null) {
  const createSignedUrl = vi.fn(async () => ({ data: signed ? { signedUrl: signed } : null, error: signed ? null : { message: 'nope' } }))
  const from = vi.fn(() => ({ createSignedUrl }))
  return { client: { storage: { from } } as unknown as Parameters<typeof signDownloadUrl>[0], from, createSignedUrl }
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
  it('signs a Storage address for seven days', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', BASE)
    const { client, from, createSignedUrl } = fakeClient(`${BASE}/storage/v1/object/sign/library-media/r.mp3?token=t`)
    const out = await signDownloadUrl(client, `${BASE}/storage/v1/object/public/library-media/r.mp3`)
    expect(out).toContain('token=t')
    expect(from).toHaveBeenCalledWith('library-media')
    expect(createSignedUrl).toHaveBeenCalledWith('r.mp3', DOWNLOAD_LINK_TTL_SECONDS)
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
