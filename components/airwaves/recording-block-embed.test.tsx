// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RecordingBlockEmbed } from './recording-block-embed'

vi.mock('@/components/airwaves/player', () => ({
  AirwavesPlayer: ({ title, src }: { title: string; src: string }) => <div data-player={src}>{title}</div>,
}))

// The network is a stand-in: each test says what the player payload route answers. These prove what
// a listener sees in each state of a page embed or an attached recording, never what the route decides.
describe('a recording embedded in a page', () => {
  const host = document.createElement('div')
  const fetcher = vi.fn()
  let root: ReturnType<typeof createRoot>
  const answer = (body: unknown, ok = true) => fetcher.mockResolvedValueOnce({ ok, json: async () => body })
  const show = async (recordingId: string) => {
    await act(async () => { root.render(<RecordingBlockEmbed recordingId={recordingId} />) })
  }
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('fetch', fetcher)
    fetcher.mockReset()
    document.body.append(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  })

  it('shows a waiting state while the answer is away', async () => {
    fetcher.mockReturnValueOnce(new Promise(() => {}))
    await show('rec-1')
    expect(host.querySelector('[role="status"]')?.getAttribute('aria-label')).toBe('Loading recording')
    expect(host.querySelector('[data-player]')).toBeNull()
  })

  it('plays through the address the route gave, and nothing else', async () => {
    answer({ status: 'ok', recording: { id: 'rec-1', kind: 'audio', src: '/api/airwaves/media/rec-1/audio.mp3', title: 'Morning Drift' } })
    await show('rec-1')
    expect(fetcher).toHaveBeenCalledWith('/api/airwaves/recordings/rec-1', expect.anything())
    expect(host.querySelector('[data-player]')?.getAttribute('data-player')).toBe('/api/airwaves/media/rec-1/audio.mp3')
  })

  it('tells a non-member to join, and a member without access that access is needed, with no player', async () => {
    answer({ status: 'locked', title: 'Members Hour', mediaKind: 'audio' })
    await show('rec-1')
    expect(host.textContent).toContain('Join this space to listen.')
    expect(host.querySelector('[data-player]')).toBeNull()

    answer({ status: 'locked', title: 'Supporter Session', mediaKind: 'video', reason: 'access' })
    await show('rec-2')
    expect(host.textContent).toContain('This recording needs access you do not have right now.')
    expect(host.querySelector('[data-player]')).toBeNull()
  })

  it('tells a visitor a withdrawn recording is not available, never to pick one, and asks again on request', async () => {
    answer({ status: 'missing' })
    await show('rec-1')
    expect(host.textContent).toContain('This recording is not available right now.')
    expect(host.textContent).not.toContain('Pick a recording')
    expect(host.querySelector('[data-player]')).toBeNull()

    // The show was published again in the meantime.
    answer({ status: 'ok', recording: { id: 'rec-1', kind: 'audio', src: '/api/airwaves/media/rec-1/audio.mp3', title: 'Morning Drift' } })
    await act(async () => { [...host.querySelectorAll('button')].find((b) => b.textContent === 'Try again')!.click() })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(host.querySelector('[data-player]')).not.toBeNull()
  })

  it('offers the same way back when the request itself fails', async () => {
    answer({}, false)
    await show('rec-1')
    expect(host.textContent).toContain('This recording is not available right now.')
    fetcher.mockRejectedValueOnce(new Error('offline'))
    await act(async () => { [...host.querySelectorAll('button')].find((b) => b.textContent === 'Try again')!.click() })
    expect(host.textContent).toContain('This recording is not available right now.')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('keeps the editor hint for a block with no recording picked, and asks the server nothing', async () => {
    await show('  ')
    expect(host.textContent).toContain('Pick a recording to play it here.')
    expect(host.querySelector('button')).toBeNull()
    expect(fetcher).not.toHaveBeenCalled()
  })
})
