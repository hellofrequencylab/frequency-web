// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { InviteActions } from './invite-actions'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const LINK = 'https://example.test/fifth-seat?by=D4-tW9nLRp-hZXCGdyiVDg'

let root: Root | undefined
let host: HTMLDivElement

/** Give the test browser a part for one test, and put back what was there (or nothing) afterwards. */
const lent: Array<[target: object, name: string, before: PropertyDescriptor | undefined]> = []
function lend(target: object, name: string, value: unknown) {
  lent.push([target, name, Object.getOwnPropertyDescriptor(target, name)])
  Object.defineProperty(target, name, { value, configurable: true, writable: true })
}

function mount() {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root!.render(<InviteActions url={LINK} />))
}
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === label)
const status = () => host.querySelector('[role="status"]')
async function press(label: string) {
  await act(async () => {
    button(label)?.click()
  })
}

beforeEach(() => {
  // Neither button may tell a server anything, so every way out is watched.
  lend(globalThis, 'fetch', vi.fn())
  lend(navigator, 'sendBeacon', vi.fn())
})
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  for (const [target, name, before] of lent.splice(0).reverse()) {
    if (before) Object.defineProperty(target, name, before)
    else Reflect.deleteProperty(target, name)
  }
  vi.useRealTimers()
})

describe('the copy button', () => {
  it('copies the link exactly, says so, and goes back after a moment', async () => {
    // Only the clock the button waits on is faked: React's own scheduling keeps running in real time.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const writeText = vi.fn(async () => {})
    lend(navigator, 'clipboard', { writeText })
    mount()
    expect(button('Copy link')?.getAttribute('type')).toBe('button')
    expect(status()?.textContent).toBe('')

    await press('Copy link')
    expect(writeText).toHaveBeenCalledExactlyOnceWith(LINK)
    expect(button('Link copied')).toBeDefined()
    expect(status()?.textContent).toBe('Link copied.')
    expect(status()?.className).toBe('sr-only')

    await act(async () => {
      vi.advanceTimersByTime(2500)
    })
    expect(button('Copy link')).toBeDefined()
    expect(status()?.textContent).toBe('')
  })

  it('copies the older way where the clipboard is closed', async () => {
    const execCommand = vi.fn(() => true)
    lend(document, 'execCommand', execCommand)
    mount()
    await press('Copy link')
    expect(execCommand).toHaveBeenCalledExactlyOnceWith('copy')
    expect(status()?.textContent).toBe('Link copied.')
    // The field it borrowed to copy from is gone again.
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('says so in plain sight when the link could not be copied, and keeps the button ready', async () => {
    mount()
    await press('Copy link')
    expect(status()?.textContent).toBe('Copying did not work in this browser. Select the link above and copy it yourself.')
    expect(status()?.className).toBe('fst-card-note')
    expect(button('Copy link')?.disabled).toBe(false)
    expect(document.querySelector('textarea')).toBeNull()
  })
})

describe('the share button', () => {
  it('is not there in a browser that cannot share', () => {
    mount()
    expect(button('Share')).toBeUndefined()
    expect(host.querySelectorAll('button')).toHaveLength(1)
  })

  it('hands the plain link to the share sheet', async () => {
    const share = vi.fn(async () => {})
    lend(navigator, 'share', share)
    mount()
    await press('Share')
    expect(share).toHaveBeenCalledExactlyOnceWith({ title: 'The Fifth Seat', text: 'Sit next to me.', url: LINK })
    expect(status()?.textContent).toBe('')
  })

  it('treats a closed share sheet as a choice, and anything else as a fault worth saying', async () => {
    const share = vi.fn(async () => {})
    lend(navigator, 'share', share)
    mount()

    share.mockRejectedValueOnce(Object.assign(new Error('closed'), { name: 'AbortError' }))
    await press('Share')
    expect(status()?.textContent).toBe('')

    share.mockRejectedValueOnce(new Error('not allowed'))
    await press('Share')
    expect(status()?.textContent).toBe('Sharing did not work in this browser. Copy the link instead.')
    expect(status()?.className).toBe('fst-card-note')
  })
})

describe('what the buttons send', () => {
  it('is nothing: a copy and a share stay on the person’s own device', async () => {
    lend(navigator, 'clipboard', { writeText: vi.fn(async () => {}) })
    lend(navigator, 'share', vi.fn(async () => {}))
    mount()
    await press('Copy link')
    await press('Share')
    expect(globalThis.fetch).not.toHaveBeenCalled()
    expect(navigator.sendBeacon).not.toHaveBeenCalled()
    expect(document.cookie).toBe('')
  })
})
