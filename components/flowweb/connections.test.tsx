// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FlowConnections } from './connections'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const source = {
  id: 'local-pulse', title: 'Local pulse',
  lines: ['Public events starting in the next 14 days: 3.', 'Check the public calendar before sharing a roundup.', 'Private details'],
}
let host: HTMLDivElement
let root: Root
const copy = vi.fn()
const network = vi.fn()
const render = (spaceId: string, selected: typeof source | null) =>
  act(() => root.render(<FlowConnections spaceId={spaceId} source={selected} />))
async function click(text: string) {
  const button = Array.from(host.querySelectorAll('button')).find(el => el.textContent === text)
  expect(button).toBeTruthy()
  await act(async () => button!.click())
}
function paste(text: string) {
  const input = host.querySelector('textarea:not([readonly])')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
function marker() {
  return host.querySelector('textarea[readonly]')!.textContent!.match(/ROUNDUP [a-f0-9]{8}/)![0]
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('fetch', network)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'clipboard')
  expect(network).not.toHaveBeenCalled()
})

it('shows no provider controls for an unavailable or private recipe', () => {
  for (const selected of [null, { ...source, id: 'members' }, { ...source, lines: [] }]) {
    render('a', selected)
    expect(host.querySelector('button, a, textarea')).toBeNull()
    expect(host.textContent).not.toContain('Private details')
  }
  expect(copy).not.toHaveBeenCalled()
})
it('exports only after a click and lets the owner compare, copy and discard without a network call', async () => {
  render('secret-space-id', source)
  await click('Review request')
  const header = marker()
  expect(copy).not.toHaveBeenCalled()
  expect(host.textContent).not.toContain('Private details')
  await click('Copy request')
  expect(copy.mock.calls[0][0]).toContain(header)
  expect(copy.mock.calls[0][0]).not.toMatch(/secret-space-id|Private details/)
  const links = Array.from(host.querySelectorAll('a'))
  expect(links.map(link => link.href)).toEqual(['https://chatgpt.com/', 'https://claude.ai/'])
  expect(links.every(link => link.rel.includes('noreferrer') && link.rel.includes('noopener'))).toBe(true)
  paste(header + '\n<img src=x> Check the calendar.')
  await click('Compare draft')
  expect(host.querySelector('img')).toBeNull()
  expect(host.querySelector('[aria-invalid=true]')).toBeTruthy()
  expect(copy).toHaveBeenCalledTimes(1)
  paste(header + '\nHave a look at the calendar.')
  await click('Compare draft')
  expect(host.textContent).toContain('Proposed draft')
  expect(host.textContent).toContain('Public events starting in the next 14 days: 3.')
  expect(copy).toHaveBeenCalledTimes(1)
  await click('Copy draft')
  expect(copy.mock.calls[1][0]).toBe('There are 3 public events starting in the next 14 days.\n\nHave a look at the calendar.')
  await click('Discard')
  expect(host.querySelector('textarea')).toBeNull()
  expect(host.textContent).not.toContain('Have a look')
})
it('clears a request and pasted reply on Space or count changes', async () => {
  render('first', source)
  await click('Review request')
  const first = marker()
  paste(first + '\nCheck the calendar.')
  render('second', source)
  expect(host.querySelector('textarea')).toBeNull()
  await click('Review request')
  paste(first + '\nCheck the calendar.')
  await click('Compare draft')
  expect(host.querySelector('[aria-invalid=true]')).toBeTruthy()
  render('second', { ...source, lines: [source.lines[0].replace('3.', '4.'), source.lines[1]] })
  expect(host.querySelector('textarea')).toBeNull()
})
it('offers manual selection on clipboard refusal', async () => {
  copy.mockRejectedValueOnce(new Error('denied'))
  render('a', source)
  await click('Review request')
  await click('Copy request')
  const text = host.querySelector('textarea[readonly]') as HTMLTextAreaElement
  expect(text.selectionEnd).toBe(text.value.length)
  expect(host.textContent).toContain('Copy the selected text')
})
