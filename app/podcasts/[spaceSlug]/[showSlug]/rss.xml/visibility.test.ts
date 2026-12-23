import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

const services = vi.hoisted(() => ({ visible: vi.fn(), feed: vi.fn(), render: vi.fn() }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: services.visible }))
vi.mock('@/lib/airwaves/shows', () => ({ assembleShowFeed: services.feed }))
vi.mock('@/lib/airwaves/rss', () => ({ buildShowRssXml: services.render }))
vi.mock('@/lib/site', () => ({ SITE_URL: 'https://example.org' }))

function poll() {
  return GET(new Request('https://example.org/podcasts/space/show/rss.xml'), {
    params: Promise.resolve({ spaceSlug: 'space', showSlug: 'show' }),
  })
}

describe('anonymous podcast delivery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    services.visible.mockResolvedValue({ id: 's' })
    services.feed.mockResolvedValue({ episodes: [] })
    services.render.mockReturnValue('<rss/>')
  })

  it('rechecks Space access without a viewer when a previously visible feed is requested again', async () => {
    const live = await poll()
    expect(live.status).toBe(200)
    expect(live.headers.get('cache-control')).toBe('no-store')
    expect(services.visible).toHaveBeenCalledWith('space', null)
    services.visible.mockResolvedValue(null)
    expect((await poll()).status).toBe(404)
    expect(services.feed).toHaveBeenCalledTimes(1)
    expect(services.render).toHaveBeenCalledTimes(1)
  })

  it('does not render a feed after the show has been withdrawn', async () => {
    services.feed.mockResolvedValue(null)
    expect((await poll()).status).toBe(404)
    expect(services.render).not.toHaveBeenCalled()
  })
})
