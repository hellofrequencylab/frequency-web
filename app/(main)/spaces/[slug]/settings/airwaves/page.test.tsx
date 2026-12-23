import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AirwavesConsolePage from './page'
import type { Recording } from '@/lib/airwaves/types'

// MOCKED: the session, the Space, its permission checks and every Airwaves read. This reads what the
// page hands to the browser for each kind of caller: who is turned away, where the back link goes,
// and which fields of a recording a browse-only member receives.
const seams = vi.hoisted(() => ({
  caller: vi.fn(), space: vi.fn(), manage: vi.fn(), caps: vi.fn(), feature: vi.fn(), recordings: vi.fn(), shows: vi.fn(), attached: vi.fn(),
}))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: seams.caller }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: seams.space }))
vi.mock('@/lib/spaces/entitlements', () => ({ resolveSpaceManageAccess: seams.manage, getSpaceCapabilities: seams.caps }))
vi.mock('@/lib/spaces/functions', () => ({ spaceFunctionAccess: seams.feature }))
vi.mock('@/lib/airwaves/recordings', () => ({ listRecordingsForSpace: seams.recordings }))
vi.mock('@/lib/airwaves/shows', () => ({ listShowsForSpace: seams.shows, getAssetMeta: vi.fn(async () => null) }))
vi.mock('@/lib/airwaves/attach-actions', () => ({ listAttachedRecordings: seams.attached }))
vi.mock('@/components/airwaves/recording-engagement', () => ({ RecordingEngagement: () => null }))
vi.mock('@/components/templates/console-templates', () => ({ ConsoleFocusTemplate: () => null }))
vi.mock('@/lib/site', () => ({ SITE_URL: 'https://frequency.example.test' }))
vi.mock('./airwaves-console', () => ({ AirwavesConsole: () => null }))

const SPACE = { id: 'studio', slug: 'sample-studio', name: 'Sample Studio', brandName: null, type: 'business' }
const PAID: Recording = {
  id: 'rec-paid', spaceId: 'studio', showId: null, loomAssetId: 'file-1', mediaKind: 'audio', title: 'Supporter Session',
  slug: null, description: 'Notes for supporters', transcript: 'Every word of the paid session', chapters: [{ startMs: 0, title: 'Opening' }],
  durationSeconds: 600, price: { mode: 'fixed', amountCents: 500 } as Recording['price'], requiredEntitlement: 'supporters',
  visibility: 'space', publishedAt: null, sortOrder: 0, createdAt: '', updatedAt: '',
}

type ConsoleProps = { recordings: Recording[]; canEdit: boolean; shows: unknown[] }
type Frame = ReactElement<{ back?: { href: string; label: string }; description: string; children: ReactElement<ConsoleProps> }>
const open = async () => (await AirwavesConsolePage({ params: Promise.resolve({ slug: 'sample-studio' }) })) as Frame
const consoleProps = (page: Frame) => page.props.children.props

function caller(kind: 'editor' | 'member' | 'none' | 'signed-out') {
  seams.caller.mockResolvedValue(kind === 'signed-out' ? null : { id: kind, webRole: null })
  seams.manage.mockResolvedValue({ canManage: kind === 'editor', staffViewing: false })
  seams.caps.mockResolvedValue({
    role: kind === 'editor' ? 'editor' : kind === 'member' ? 'member' : null,
    canEditProfile: kind === 'editor',
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  seams.space.mockResolvedValue(SPACE)
  seams.feature.mockReturnValue(true)
  seams.recordings.mockResolvedValue([PAID])
  seams.shows.mockResolvedValue([{ id: 'show-1', coverAssetId: null }])
  seams.attached.mockResolvedValue([])
})

describe('the Airwaves page in a Space', () => {
  it.each(['none', 'signed-out'] as const)('answers not found for a caller with no seat (%s), before reading any recording', async (kind) => {
    caller(kind)
    await expect(open()).rejects.toThrow('NOT_FOUND')
    expect(seams.recordings).not.toHaveBeenCalled()
    expect(seams.shows).not.toHaveBeenCalled()
  })

  it('answers not found when the Space is not visible to the caller', async () => {
    caller('editor')
    seams.space.mockResolvedValue(null)
    await expect(open()).rejects.toThrow('NOT_FOUND')
    expect(seams.recordings).not.toHaveBeenCalled()
  })

  it('gives an editor every field, the shows, and a way back to Manage', async () => {
    caller('editor')
    const page = await open()
    expect(page.props.back).toEqual({ href: '/spaces/sample-studio/manage', label: 'Manage' })
    expect(consoleProps(page).canEdit).toBe(true)
    expect(consoleProps(page).recordings).toEqual([PAID])
    expect(consoleProps(page).shows).toHaveLength(1)
  })

  it('gives a member the titles only, no shows, and a way back to the Space', async () => {
    caller('member')
    const page = await open()
    expect(page.props.back).toEqual({ href: '/spaces/sample-studio', label: 'Sample Studio' })
    const props = consoleProps(page)
    expect(props.canEdit).toBe(false)
    expect(props.recordings).toMatchObject([{ id: 'rec-paid', title: 'Supporter Session', mediaKind: 'audio' }])
    expect(JSON.stringify(props)).not.toContain('Every word of the paid session')
    expect(JSON.stringify(props)).not.toContain('Notes for supporters')
    expect(JSON.stringify(props)).not.toContain('Opening')
    expect(props.shows).toEqual([])
    expect(seams.shows).not.toHaveBeenCalled()
    expect(seams.attached).not.toHaveBeenCalled()
  })

  it('when Airwaves is off: an editor is told so with a way back, a member gets not found', async () => {
    seams.feature.mockReturnValue(false)
    caller('editor')
    const locked = await open()
    expect(locked.props.back).toEqual({ href: '/spaces/sample-studio/manage?section=programs', label: 'Content' })
    expect(locked.props.description).toContain('Turn on Airwaves')
    expect(seams.recordings).not.toHaveBeenCalled()

    caller('member')
    await expect(open()).rejects.toThrow('NOT_FOUND')
    expect(seams.recordings).not.toHaveBeenCalled()
  })
})
