import { describe, expect, it } from 'vitest'
import { isPostPhotoUrl, objectPathFromSegments, postPhotoUrl, storageRedirectTarget, storedFormsFor } from './post-photo-path'

describe('post photo paths (SEC-083)', () => {
  it('stores the gated app path, never a public storage URL', () => {
    const url = postPhotoUrl('abc/1700-photo.jpg')
    expect(url).toBe('/api/post-photo/abc/1700-photo.jpg')
    expect(isPostPhotoUrl(url)).toBe(true)
    expect(url).not.toMatch(/storage\/v1\/object\/public/)
  })

  it('refuses segments that could leave the owner folder layout', () => {
    expect(objectPathFromSegments(['abc'])).toBeNull()
    expect(objectPathFromSegments(['abc', '..', 'x.jpg'])).toBeNull()
    expect(objectPathFromSegments(['abc', ''])).toBeNull()
    expect(objectPathFromSegments(['abc', 'a\\b.jpg'])).toBeNull()
    expect(objectPathFromSegments(['abc', 'x.jpg'])).toBe('abc/x.jpg')
  })

  it('matches a post by its gated path or its old public URL', () => {
    const forms = storedFormsFor('abc/x.jpg')
    expect(forms).toContain('/api/post-photo/abc/x.jpg')
    expect(forms).toContain('https://api.frequencylocal.com/storage/v1/object/public/posts/abc/x.jpg')
  })

  it('allows only plain names, so an encoded or odd part never reaches Storage', () => {
    expect(objectPathFromSegments(['abc', 'x/y.jpg'])).toBeNull()
    expect(objectPathFromSegments(['abc', '%2e%2e'])).toBeNull()
    expect(objectPathFromSegments(['abc', 'a b.jpg'])).toBeNull()
    expect(objectPathFromSegments(['abc', '.hidden'])).toBeNull()
    expect(objectPathFromSegments(['3f2a-uid', '1700000000-photo_1.jpg'])).toBe('3f2a-uid/1700000000-photo_1.jpg')
  })

  it('redirects only to our own Storage host and the posts bucket', () => {
    const base = 'https://api.frequencylocal.com'
    const ok = `${base}/storage/v1/object/sign/posts/abc/x.jpg?token=t`
    expect(storageRedirectTarget(ok, base)?.toString()).toBe(ok)
    expect(storageRedirectTarget('https://evil.example/storage/v1/object/sign/posts/abc/x.jpg', base)).toBeNull()
    expect(storageRedirectTarget(`${base}/storage/v1/object/sign/avatars/abc/x.jpg`, base)).toBeNull()
    expect(storageRedirectTarget(`http://api.frequencylocal.com/storage/v1/object/sign/posts/a/x.jpg`, base)).toBeNull()
  })
})
