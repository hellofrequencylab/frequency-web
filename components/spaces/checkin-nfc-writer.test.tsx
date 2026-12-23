// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CheckinNfcWriter } from './checkin-nfc-writer'

const link = 'https://frequencylocal.com/q/test?m=nfc'
const write = vi.fn()
const scan = vi.fn()
const readers: FakeTag[] = []
let root: Root
let host: HTMLElement

class FakeTag {
  write = write
  scan = scan
  onreading?: (message: { message: { records: { recordType: string; data: ArrayBuffer }[] } }) => void
  constructor() { readers.push(this) }
  read(url: string) {
    this.onreading?.({ message: { records: [{ recordType: 'url', data: new TextEncoder().encode(url).buffer }] } })
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('NDEFReader', FakeTag)
  readers.length = 0
  write.mockReset()
  scan.mockReset()
  host = document.createElement('div')
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** Press Write to NFC tag, then answer the question with Write now. Both are the first button. */
async function confirmWrite() {
  await act(async () => host.querySelector('button')?.click())
  await act(async () => host.querySelector('button')?.click())
}
async function program() {
  await act(async () => root.render(createElement(CheckinNfcWriter, { link, kind: 'code' })))
  await confirmWrite()
}

describe('before anything is written', () => {
  it('asks first: one press starts no write, and says the tag is replaced', async () => {
    await act(async () => root.render(createElement(CheckinNfcWriter, { link, kind: 'code' })))
    await act(async () => host.querySelector('button')?.click())
    expect(write).not.toHaveBeenCalled()
    expect(readers).toHaveLength(0)
    expect(host.textContent).toContain('This writes the code link and replaces whatever the tag holds now.')
    expect([...host.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Write now', 'Cancel'])
  })
  it('Cancel goes back with nothing written, and the question is asked again next time', async () => {
    await act(async () => root.render(createElement(CheckinNfcWriter, { link, kind: 'code' })))
    await act(async () => host.querySelector('button')?.click())
    await act(async () => host.querySelectorAll('button')[1]!.click())
    expect(write).not.toHaveBeenCalled()
    expect([...host.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Write to NFC tag'])
    await act(async () => host.querySelector('button')?.click())
    expect(write).not.toHaveBeenCalled()
    expect(host.textContent).toContain('replaces whatever the tag holds now')
  })
  it('asks again after a failed attempt, so a retry is never one stray press', async () => {
    await program()
    act(() => vi.advanceTimersByTime(21000))
    await act(async () => host.querySelector('button')?.click())
    expect(write).toHaveBeenCalledTimes(1)
    await act(async () => host.querySelector('button')?.click())
    expect(write).toHaveBeenCalledTimes(2)
  })
  it('says where to write a tag in a browser without Web NFC, and offers no dead button', async () => {
    vi.unstubAllGlobals()
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    await act(async () => root.render(createElement(CheckinNfcWriter, { link, kind: 'code' })))
    expect(host.querySelector('button')).toBeNull()
    expect(host.textContent).toContain('open this page in Chrome on an Android phone')
  })
  it('names the browser that cannot write a tag: Safari on an iPhone, then Firefox', async () => {
    vi.unstubAllGlobals()
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const agent = vi.spyOn(window.navigator, 'userAgent', 'get')
    agent.mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1')
    await act(async () => root.render(createElement(CheckinNfcWriter, { link, kind: 'code' })))
    expect(host.querySelector('button')).toBeNull()
    expect(host.textContent).toContain('Browsers on iPhone and iPad cannot write NFC tags.')
    expect(host.textContent).toContain('open this page in Chrome on an Android phone')
    await act(async () => root.unmount())
    root = createRoot(host)
    agent.mockReturnValue('Mozilla/5.0 (Android 15; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0')
    await act(async () => root.render(createElement(CheckinNfcWriter, { link, kind: 'code' })))
    expect(host.querySelector('button')).toBeNull()
    expect(host.textContent).toContain('Firefox cannot write NFC tags.')
    agent.mockRestore()
  })
})

describe('NFC write and verify', () => {
  it('writes the tracked URL and waits for an exact read-back before confirming', async () => {
    await program()
    expect(write.mock.calls[0]?.[0]).toEqual({ records: [{ recordType: 'url', data: link }] })
    expect(host.textContent).toContain('Tap the tag once more')
    act(() => readers.at(-1)!.read(link))
    expect(host.textContent).toContain('Verified')
    expect(scan.mock.calls[0]?.[0].signal.aborted).toBe(true)
  })
  it('rejects a tag carrying the unmarked QR link', async () => {
    await program()
    act(() => readers.at(-1)!.read(link.split('?')[0]!))
    expect(host.textContent).toContain('does not match')
  })
  it('aborts a pending scan when the user closes the tools', async () => {
    await program()
    act(() => root.render(null))
    expect(scan.mock.calls[0]?.[0].signal.aborted).toBe(true)
  })
  it('returns to a retryable state after a missing read and ignores late results', async () => {
    await program()
    act(() => vi.advanceTimersByTime(21000))
    act(() => readers.at(-1)!.read(link))
    expect(host.textContent).toContain('could not be verified')
    expect(host.querySelector('button')?.disabled).toBe(false)
  })
  it('aborts a stuck write before another attempt', async () => {
    write.mockReturnValue(new Promise(() => {}))
    await program()
    act(() => vi.advanceTimersByTime(31000))
    expect(write.mock.calls[0]?.[1].signal.aborted).toBe(true)
    expect(host.querySelector('button')?.disabled).toBe(false)
  })
})


describe('NFC session control', () => {
  it('cancels a pending write and ignores a late hardware response', async () => {
    let resolveWrite!: () => void
    write.mockReturnValueOnce(new Promise<void>(resolve => { resolveWrite = resolve }))
    await program()
    const cancel = host.querySelectorAll('button')[1]!
    expect(cancel.textContent).toBe('Cancel write')
    act(() => cancel.click())
    expect(write.mock.calls[0]?.[1].signal.aborted).toBe(true)
    await act(async () => resolveWrite())
    expect(scan).not.toHaveBeenCalled()
    expect(host.textContent).toContain('Write canceled')
    expect(host.querySelector('button')?.disabled).toBe(false)
  })
  it('stops verification and allows a clean retry without a stale result', async () => {
    await program()
    const previous = readers.at(-1)!
    const cancel = host.querySelectorAll('button')[1]!
    expect(cancel.textContent).toBe('Cancel verification')
    act(() => cancel.click())
    expect(host.textContent).toContain('The tag was written')
    expect(scan.mock.calls[0]?.[0].signal.aborted).toBe(true)
    await confirmWrite()
    act(() => previous.read(link))
    expect(host.textContent).toContain('Tap the tag once more')
    act(() => readers.at(-1)!.read(link))
    expect(host.textContent).toContain('Verified')
  })
  it('resets busy state on a link change and never carries verification over to another code', async () => {
    await program()
    const next = link + '&next=1'
    act(() => root.render(createElement(CheckinNfcWriter, { link: next, kind: 'code' })))
    expect(scan.mock.calls[0]?.[0].signal.aborted).toBe(true)
    expect(host.querySelector('button')?.disabled).toBe(false)
    await confirmWrite()
    act(() => readers.at(-1)!.read(next))
    expect(host.textContent).toContain('Verified')
    act(() => root.render(createElement(CheckinNfcWriter, { link, kind: 'code' })))
    expect(host.textContent).not.toContain('Verified')
    expect(host.querySelector('button')?.disabled).toBe(false)
  })
})

// Round 5: the states a phone can end in that had no test. The phone, its NFC radio and the tag are
// test doubles; no phone wrote a tag.
describe('when the phone says no', () => {
  it('says NFC permission was denied, writes nothing, and asks again on the next try', async () => {
    write.mockRejectedValueOnce(Object.assign(new Error('denied'), { name: 'NotAllowedError' }))
    await program()
    expect(host.textContent).toContain('NFC permission was denied.')
    expect(host.querySelector('[role="status"]')?.className).toContain('text-danger')
    expect(scan).not.toHaveBeenCalled()
    expect([...host.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Write to NFC tag'])
    // The retry is the question again, never one stray press.
    await act(async () => host.querySelector('button')?.click())
    expect(write).toHaveBeenCalledTimes(1)
    expect(host.textContent).toContain('replaces whatever the tag holds now')
  })
  it('says the write failed when the tag is pulled away mid-write, and never claims it was verified', async () => {
    write.mockRejectedValueOnce(Object.assign(new Error('io'), { name: 'NetworkError' }))
    await program()
    expect(host.textContent).toContain('Write failed. Try again.')
    expect(host.textContent).not.toContain('Verified')
    expect(scan).not.toHaveBeenCalled()
  })
  it('says a tag that cannot be read back was written but is not verified', async () => {
    await program()
    await act(async () => {
      const reader = readers.at(-1) as unknown as { onreadingerror?: () => void }
      reader.onreadingerror?.()
    })
    expect(host.textContent).toContain('The tag was written but could not be verified.')
    expect(host.textContent).not.toContain('Verified.')
  })
  it('does not accept a tag that carries the link plus a second record', async () => {
    await program()
    const data = new TextEncoder().encode(link).buffer
    act(() => readers.at(-1)!.onreading?.({ message: { records: [{ recordType: 'url', data }, { recordType: 'text', data }] } }))
    expect(host.textContent).toContain('The tag does not match the code link. Write it again.')
  })
})
