// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AirwavesPlayer } from './airwaves-player'
import { LINK_RECOVERY_GAP_MS, mayRecoverLink } from './playback'

// SEEKING AFTER A SIGNED LINK EXPIRES. The player's address is the media door, which redirects to a
// link that lives 60 seconds at most for a paid recording. A browser keeps using the link it was
// redirected to, so a seek or a new range request after the link ends fails. The player must then ask
// the door again (a fresh check and a fresh link) and carry on from the same place.
//
// SIMULATION in jsdom: there is no real media element here. `load`, `play` and `pause` are stand-ins,
// the position is a plain property, and the failed request is an `error` event fired by hand. What is
// proven is what the player does when the element reports the failure. No browser, phone or real
// signed link was used.

const DOOR = '/api/airwaves/media/33333333-3333-4333-8333-333333333333/audio.mp3'
const host = document.createElement('div')
let root: ReturnType<typeof createRoot>
let el: HTMLAudioElement
let position = 0
const load = vi.fn(() => { position = 0 })
const play = vi.fn(async () => {})

function mount() {
  act(() => root.render(<AirwavesPlayer id="rec-1" kind="audio" src={DOOR} title="Supporter Session" durationSec={3600} />))
  el = host.querySelector('audio')!
  Object.defineProperty(el, 'currentTime', { configurable: true, get: () => position, set: (next: number) => { position = next } })
  Object.defineProperty(el, 'duration', { configurable: true, get: () => 3600 })
}
const fire = (name: string) => act(() => { el.dispatchEvent(new Event(name)) })
const panel = () => host.textContent?.includes('This recording will not play right now.') === true
const tryAgain = () => [...host.querySelectorAll('button')].find((button) => button.textContent === 'Try again')

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-03-01T12:00:00Z'))
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(load)
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  position = 0
  document.body.append(host)
  root = createRoot(host)
  mount()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  load.mockClear()
  play.mockClear()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the rule for asking the door again', () => {
  it('needs a file that had loaded, and at least the gap since the last automatic try', () => {
    expect(mayRecoverLink(true, 0, LINK_RECOVERY_GAP_MS)).toBe(true)
    expect(mayRecoverLink(false, 0, LINK_RECOVERY_GAP_MS)).toBe(false)
    expect(mayRecoverLink(true, 1_000, 1_000 + LINK_RECOVERY_GAP_MS - 1)).toBe(false)
    expect(mayRecoverLink(true, 1_000, 1_000 + LINK_RECOVERY_GAP_MS)).toBe(true)
  })
})

describe('seeking after the signed link has expired', () => {
  it('asks the door for a fresh link and resumes playing from the place the listener chose', async () => {
    await fire('loadedmetadata')
    await fire('play')
    position = 1500 // the listener drags to 25:00; the old link has ended
    await fire('seeking')
    await fire('error')

    expect(load).toHaveBeenCalledTimes(1)
    expect(panel()).toBe(false)
    expect(el.getAttribute('src')).toBe(DOOR) // still the door, so the next request is checked again
    expect(position).toBe(0) // the stand-in load reset the element, as a real one does

    await fire('loadedmetadata')
    expect(position).toBe(1500)
    expect(play).toHaveBeenCalledTimes(1)
    expect(panel()).toBe(false)
  })

  it('resumes at the same place without starting playback when the listener had paused', async () => {
    await fire('loadedmetadata')
    await fire('play')
    await fire('pause')
    position = 900
    await fire('error')
    expect(load).toHaveBeenCalledTimes(1)
    await fire('loadedmetadata')
    expect(position).toBe(900)
    expect(play).not.toHaveBeenCalled()
  })

  it('recovers again when a later link also ends, an hour-long recording on 60 second links', async () => {
    await fire('loadedmetadata')
    await fire('play')
    for (const at of [70, 140, 2000]) {
      vi.setSystemTime(Date.now() + 70_000)
      position = at
      await fire('error')
      await fire('loadedmetadata')
      expect(position).toBe(at)
      await fire('playing')
    }
    expect(load).toHaveBeenCalledTimes(3)
    expect(play).toHaveBeenCalledTimes(3)
    expect(panel()).toBe(false)
  })

  it('stops and says so when the door refuses the fresh request (access ended), without asking in a loop', async () => {
    await fire('loadedmetadata')
    await fire('play')
    position = 1500
    await fire('error') // the link ended: one automatic request to the door
    await fire('error') // the door answered not available
    await fire('error')
    expect(load).toHaveBeenCalledTimes(1)
    expect(panel()).toBe(true)
    expect(play).not.toHaveBeenCalled()

    // Try again asks the door once more and keeps the listener's place if access is back.
    await act(async () => { tryAgain()!.click() })
    expect(load).toHaveBeenCalledTimes(2)
    expect(panel()).toBe(false)
    await fire('loadedmetadata')
    expect(position).toBe(1500)
  })

  it('does not loop on a file that loads and then fails straight away', async () => {
    await fire('loadedmetadata')
    position = 300
    await fire('error')
    await fire('loadedmetadata')
    position = 300
    await fire('error') // again, inside the gap
    expect(load).toHaveBeenCalledTimes(1)
    expect(panel()).toBe(true)
  })

  it('shows the error at once when the recording never loaded, with nothing to resume', async () => {
    await fire('error')
    expect(load).not.toHaveBeenCalled()
    expect(panel()).toBe(true)
  })
})

it('stores a pause, resumes on return and clears the position near the end', async () => {
  await fire('loadedmetadata')
  await fire('play')
  position = 95
  await fire('pause')
  act(() => root.unmount())
  position = 0
  root = createRoot(host)
  mount()
  await fire('loadedmetadata')
  const button = [...host.querySelectorAll('button')].find(b => b.textContent === 'Resume from 1:35')
  expect(button).toBeDefined()
  await act(async () => button!.click())
  expect(position).toBe(95)
  expect(play).toHaveBeenCalledOnce()
  position = 3599
  await fire('pause')
  act(() => root.unmount())
  root = createRoot(host)
  mount()
  expect(host.textContent).not.toContain('Resume from')
})
