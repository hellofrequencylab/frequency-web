// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { NfcWriter } from './nfc-writer'

it.each([
  ['https://frequencylocal.com/q/guide', 'https://frequencylocal.com/q/guide?m=nfc'],
  ['https://frequencylocal.com/n/demo?s=sample', 'https://frequencylocal.com/n/demo?s=sample&m=nfc'],
  ['https://frequencylocal.com/u/sample', 'https://frequencylocal.com/u/sample?m=nfc'],
])('confirms, writes and verifies just the selected address %s', async (url, expected) => {
  const writes = vi.fn().mockResolvedValue(undefined)
  const scans = vi.fn().mockResolvedValue(undefined)
  const tags: Tag[] = []
  class Tag {
    write = writes
    scan = scans
    onreading?: (event: { message: { records: { recordType: string; data: ArrayBuffer }[] } }) => void
    constructor() {
      tags.push(this)
    }
    tap(value: string) {
      this.onreading?.({
        message: { records: [{ recordType: 'url', data: new TextEncoder().encode(value).buffer }] },
      })
    }
  }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('NDEFReader', Tag)
  const node = document.createElement('div')
  const root = createRoot(node)
  const click = async () => act(async () => node.querySelector('button')!.click())
  try {
    await act(async () => root.render(<NfcWriter url={url} className="admin-action" />))
    expect(node.querySelector('.admin-action')).toBeTruthy()
    await click()
    expect(writes).not.toHaveBeenCalled()
    await click()
    expect(writes).toHaveBeenCalledTimes(1)
    expect(writes.mock.calls[0]?.[0]).toEqual({ records: [{ recordType: 'url', data: expected }] })
    expect(scans).toHaveBeenCalledTimes(1)
    expect(node.textContent).not.toContain('Verified')
    act(() => tags.at(-1)!.tap(url))
    expect(node.textContent).toContain('does not match')
    await click()
    await click()
    act(() => tags.at(-1)!.tap(expected))
    expect(node.textContent).toContain('Verified')
    await act(async () => root.render(<NfcWriter url={url + 'new'} />))
    expect(node.textContent).not.toContain('Verified')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
