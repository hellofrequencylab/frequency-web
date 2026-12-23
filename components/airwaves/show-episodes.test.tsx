// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { removeEpisodeBookmarks, ShowEpisodes, type ShowEpisodeItem } from './show-episodes'

vi.mock('@/components/airwaves/player', () => ({
  AirwavesPlayer: ({ src }: { src: string }) => <audio src={src} />,
}))

const episodes: ShowEpisodeItem[] = ['One', 'Two'].map((title) => ({
  id: 'id-' + title,
  anchor: 'episode-' + title,
  title,
  src: 'https://example.test/' + title,
  kind: 'audio',
  description: null,
  dateLabel: '',
  durationLabel: '',
}))

function click(label: string) {
  const button = [...document.querySelectorAll('button')].find(
    (b) => b.getAttribute('aria-label') === label || b.textContent === label,
  )
  expect(button, label).toBeDefined()
  act(() => button!.click())
}

describe('Saved public episodes', () => {
  const host = document.createElement('div')
  let root: ReturnType<typeof createRoot>
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    document.body.append(host)
    root = createRoot(host)
    act(() => root.render(<ShowEpisodes episodes={episodes} />))
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    localStorage.clear()
    vi.unstubAllGlobals()
  })
  it('saves only IDs, keeps the player during sorting and forgets withdrawn episodes on a fresh render', () => {
    click('Play One')
    const audio = host.querySelector('audio')
    expect(audio).not.toBeNull()
    click('Save Two in this browser')
    expect(localStorage.getItem('frequency.airwaves.saved.v1')).toBe('["id-Two"]')
    click('Saved first')
    expect(host.querySelector('li')?.id).toBe('episode-Two')
    expect(host.querySelector('audio')).toBe(audio)
    act(() => root.render(<ShowEpisodes key="reload" episodes={episodes} />))
    expect(host.textContent).toContain('1 saved')
    act(() => root.render(<ShowEpisodes episodes={episodes.slice(0, 1)} />))
    expect(host.textContent).not.toContain('Two')
    expect(host.textContent).not.toContain('1 saved')
    act(() => root.render(<ShowEpisodes episodes={episodes} />))
    click('Remove Two from saved episodes')
    expect(localStorage.getItem('frequency.airwaves.saved.v1')).toBeNull()
  })
  it('only removes explicitly selected bookmarks and preserves later additions', () => {
    click('Save Two in this browser')
    click('Save One in this browser')
    act(() => { expect(removeEpisodeBookmarks(['id-Two'])).toBe(true) })
    expect(localStorage.getItem('frequency.airwaves.saved.v1')).toBe('["id-One"]')
    expect(host.textContent).toContain('1 saved')
    act(() => { expect(removeEpisodeBookmarks(['id-One'])).toBe(true) })
    expect(localStorage.getItem('frequency.airwaves.saved.v1')).toBeNull()
  })
  it('reports failed cleanup and warns when library changes cannot persist', () => {
    click('Save One in this browser')
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked') })
    expect(removeEpisodeBookmarks(['id-One'])).toBe(false)
    act(() => root.render(<ShowEpisodes episodes={episodes} library />))
    click('Remove One from saved episodes')
    expect(host.textContent).toContain('Storage unavailable')
    expect(localStorage.getItem('frequency.airwaves.saved.v1')).toBe('["id-One"]')
  })
  it('keeps bookmarks for this visit if storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    click('Save Two in this browser')
    expect(host.textContent).toContain('Storage unavailable')
    click('Saved first')
    expect(host.querySelector('li')?.id).toBe('episode-Two')
    expect(localStorage.length).toBe(0)
  })
})
