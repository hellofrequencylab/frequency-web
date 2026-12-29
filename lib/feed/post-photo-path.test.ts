import { describe, expect, it } from 'vitest'
import { isPostPhotoUrl, objectPathFromSegments, postPhotoUrl, storedFormsFor } from './post-photo-path'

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
})
