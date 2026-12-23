import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ me: null as string | null, list: vi.fn(), started: vi.fn() }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => mocks.me }))
vi.mock('@/lib/hunts/run-store', () => ({ listPublicTrails: mocks.list, listStartedTrails: mocks.started }))
vi.mock('@/lib/layout/index-hero', () => ({ resolveIndexHero: async () => ({}) }))
vi.mock('@/components/templates', () => ({ IndexTemplate: ({ title, action, children }: Record<string, React.ReactNode>) => <main><h1>{title}</h1>{action}{children}</main> }))

import FindTrailPage from './page'

const card = { slug: 'harbor', title: 'Harbor walk', description: 'A hook', area: 'The harbor' }
const html = async () => renderToStaticMarkup(await FindTrailPage())

beforeEach(() => {
  vi.stubEnv('HUNTS_ENABLED', 'on')
  vi.stubEnv('HUNTS_AUTHORING_ENABLED', '')
  mocks.me = null
  mocks.list.mockResolvedValue([card])
  mocks.started.mockResolvedValue([])
})
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })

describe('/play (LIVE-4806)', () => {
  it('is not there, and reads nothing, while the switch is blank', async () => {
    vi.stubEnv('HUNTS_ENABLED', '')
    await expect(FindTrailPage()).rejects.toThrow('NOT_FOUND')
    expect(mocks.list).not.toHaveBeenCalled()
  })

  it('opens each public trail, and asks for no runs when signed out', async () => {
    const out = await html()
    expect(out).toContain('href="/play/harbor"')
    expect(out).not.toContain('Carry on')
    expect(out).not.toContain('/hunts/new')
    expect(mocks.started).not.toHaveBeenCalled()
  })

  it('carries a member on where they were', async () => {
    mocks.me = 'me'
    mocks.started.mockResolvedValue([{ ...card, slug: 'pier', title: 'Pier walk', paused: false, finished: false }])
    const out = await html()
    expect(mocks.started).toHaveBeenCalledWith('me')
    expect(out).toContain('Carry on')
    expect(out).toContain('href="/hunts/pier/play"')
  })

  it('says a failed read failed', async () => {
    mocks.list.mockResolvedValue(null)
    expect(await html()).toContain('Trails are unavailable')
  })
})
