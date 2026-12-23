// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readBookmarkSync, ShowEpisodes, type ShowEpisodeItem } from './show-episodes'

vi.mock('@/components/airwaves/player', () => ({ AirwavesPlayer: () => null }))

const episodes: ShowEpisodeItem[] = ['One', 'Two'].map((title) => ({
  id: 'id-' + title, anchor: 'episode-' + title, title, src: '/api/airwaves/media/id-' + title + '/audio.mp3',
  kind: 'audio', description: null, dateLabel: '', durationLabel: '',
}))

// The account call is a stand-in. These prove what the save button does with its answer.
describe('saving an episode while signed in', () => {
  const host = document.createElement('div')
  const save = vi.fn()
  let root: ReturnType<typeof createRoot>
  const click = async (label: string) => {
    const button = [...host.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label)
    expect(button, label).toBeDefined()
    await act(async () => { button!.click() })
  }
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    document.body.append(host)
    root = createRoot(host)
    act(() => root.render(<ShowEpisodes episodes={episodes} saveAction={save} />))
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    save.mockReset()
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('sends the save and the removal to the account and remembers what the account agreed to', async () => {
    save.mockResolvedValue(true)
    await click('Save Two in this browser')
    expect(save).toHaveBeenLastCalledWith('id-Two', true)
    expect(readBookmarkSync()).toEqual({ local: ['id-Two'], base: ['id-Two'] })
    await click('Remove Two from saved episodes')
    expect(save).toHaveBeenLastCalledWith('id-Two', false)
    expect(readBookmarkSync()).toEqual({ local: [], base: [] })
  })

  it.each([
    ['signed out', async () => null],
    ['the account is full', async () => false],
    ['the request fails', async () => { throw new Error('offline') }],
  ])('keeps the save in this browser when %s, ready for the next sync', async (_label, answer) => {
    save.mockImplementation(answer)
    await click('Save One in this browser')
    expect(readBookmarkSync()).toEqual({ local: ['id-One'], base: [] })
    expect(host.textContent).toContain('1 saved')
  })
})
