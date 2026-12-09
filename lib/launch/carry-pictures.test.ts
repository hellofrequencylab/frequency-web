import { describe, expect, it } from 'vitest'
import { kitImagery } from '@/lib/create-space/preview-site'
import { carriedCoverUrl, carriedUploadKinds, launchUploadKinds } from './carry-pictures'
import { emptyDraft } from '@/lib/create-space/builder'

const ORIGIN = 'https://frequencylocal.com'

describe('carriedCoverUrl (LIVE-3346)', () => {
  it('turns a kit cover slot into that kit photo on our own origin', () => {
    const src = kitImagery('new-world').covers[1]!
    expect(carriedCoverUrl({ theme: 'new-world', cover: 's1' }, ORIGIN)).toBe(`${ORIGIN}${src}`)
  })
  it('follows the picked accent where a kit shoots its photos per accent', () => {
    const src = kitImagery('mindless', 2).covers[0]!
    expect(carriedCoverUrl({ theme: 'mindless', accent: '2', cover: 's0' }, ORIGIN)).toBe(`${ORIGIN}${src}`)
  })
  it('leaves their own upload, a missing slot and an unknown kit to other roads', () => {
    expect(carriedCoverUrl({ theme: 'new-world', cover: 'up' }, ORIGIN)).toBeNull()
    expect(carriedCoverUrl({ theme: 'new-world', cover: 's9' }, ORIGIN)).toBeNull()
    expect(carriedCoverUrl({ theme: 'not-a-kit', cover: 's0' }, ORIGIN)).toBeNull()
    expect(carriedCoverUrl({ cover: 's0' }, ORIGIN)).toBeNull()
  })
})

describe('carriedUploadKinds / launchUploadKinds (LIVE-3346)', () => {
  it('names only the pictures they chose to bring themselves', () => {
    expect(carriedUploadKinds({ cover: 'up', logo: 'word', profile: 'up' })).toEqual(['cover', 'profile'])
    expect(carriedUploadKinds({ cover: 's0' })).toEqual([])
  })
  it('reads the saved builder draft once the launch has made its Space', () => {
    const draft = { ...emptyDraft('new-world', true), name: 'Saltwater', cover: 'up', logo: 'up' as const }
    expect(launchUploadKinds({ spaceId: 'sp', resume: { draft } })).toEqual(['cover', 'logo'])
    expect(launchUploadKinds({ spaceId: null, resume: { draft } })).toEqual([])
    expect(launchUploadKinds({ spaceId: 'sp', resume: { draft: { ...draft, name: '' } } })).toEqual([])
  })
})
