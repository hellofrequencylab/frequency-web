import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ profile: 'owner-1' as string | null, canEdit: true, uploads: [] as string[], lists: [] as string[] }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => state.profile }))
vi.mock('@/lib/spaces/store', () => ({ getSpaceById: async (id: string) => (id === 'missing' ? null : { id }) }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canEditProfile: state.canEdit }) }))
vi.mock('@/lib/library/store', () => ({
  searchSpaceLibraryImages: async (id: string) => (state.lists.push(id), [{ id: 'i', title: 'Room', url: 'https://cdn.test/i', alt: null }]),
}))
vi.mock('@/lib/loom/authorized-image-upload', () => ({
  uploadAuthorizedLoomImage: async (space: string, by: string) => (state.uploads.push(`${space}:${by}`), { id: 'n', url: 'https://cdn.test/n' }),
}))
import { listSpaceEmailImages, uploadSpaceEmailImage } from './email-images'

beforeEach(() => { state.profile = 'owner-1'; state.canEdit = true; state.uploads = []; state.lists = [] })

describe('photos in a Space email', () => {
  it('an ordinary Space owner reads and fills their own Loom, with no platform role', async () => {
    expect(await listSpaceEmailImages('studio')).toHaveLength(1)
    expect(await uploadSpaceEmailImage('studio', new FormData())).toEqual({ id: 'n', url: 'https://cdn.test/n' })
    expect(state.lists).toEqual(['studio'])
    expect(state.uploads).toEqual(['studio:owner-1'])
  })

  it.each([
    ['a signed-out visitor', () => { state.profile = null }, 'studio'],
    ['someone who cannot edit the Space', () => { state.canEdit = false }, 'studio'],
    ['a Space that does not exist', () => {}, 'missing'],
  ])('refuses %s before any read or upload', async (_who, set, space) => {
    set()
    expect(await listSpaceEmailImages(space)).toEqual([])
    expect(await uploadSpaceEmailImage(space, new FormData())).toHaveProperty('error')
    expect([...state.uploads, ...state.lists]).toEqual([])
  })
})
