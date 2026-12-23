// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CodeLibrary } from './code-library'
import type { SpaceCode } from '@/lib/qr/space-codes'

const api = vi.hoisted(() => ({ refresh: vi.fn(), addSpaceCodeBatch: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: api.refresh }) }))
vi.mock('@/lib/qr/code-batch-actions', () => ({ addSpaceCodeBatch: api.addSpaceCodeBatch }))

let host: HTMLDivElement
let root: Root
const codes = ['Door', 'Window'].map(title => ({
  id: title, slug: title.toLowerCase(), title, targetUrl: '/welcome', active: true, scanCount: 4,
})) as SpaceCode[]

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  localStorage.clear()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})
async function render(viewerId = 'me', rows = codes) {
  await act(async () => root.render(
    <CodeLibrary key={viewerId} viewerId={viewerId} spaceId="sp" codes={rows} slots={2}>
      {code => <li>{code.title}</li>}
    </CodeLibrary>,
  ))
}
function enter(label: string, value: string) {
  const input = host.querySelector<HTMLInputElement | HTMLTextAreaElement>('[aria-label="' + label + '"]')!
  const prototype = input instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
  act(() => {
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
function button(text: string) {
  return Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes(text))!
}

it('filters the printable selection, files it and isolates saved folders by viewer', async () => {
  await render()
  enter('Find a code', 'Window')
  expect(button('Print sheet').textContent).toContain('(1)')
  act(() => button('Select all').click())
  enter('Folder name', 'Lobby')
  act(() => button('Move').click())
  expect(host.querySelector('select')?.value).toBe('fLobby')
  expect(localStorage.getItem('frequency.qr.folders.me.sp')).toBe('{"Window":"Lobby"}')
  await render('other')
  expect(host.textContent).not.toContain('Lobby')
  await render()
  expect(host.textContent).toContain('Lobby')
})
it('blocks invalid rows, previews a valid list and reuses its ID after a lost response', async () => {
  await render()
  api.addSpaceCodeBatch.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: ['A', 'B'] })
  enter('Code titles and links', 'North, /north\nSouth, javascript:void(0)')
  expect(button('Create').disabled).toBe(true)
  enter('Code titles and links', 'North, /north\nSouth, /south')
  expect(host.querySelectorAll('ol li')).toHaveLength(2)
  await act(async () => button('Create 2').click())
  expect(host.textContent).toContain('Retry with the same list')
  await act(async () => button('Retry this batch').click())
  expect(api.addSpaceCodeBatch.mock.calls[0][2]).toMatch(/^[0-9a-f]{16}$/)
  expect(api.addSpaceCodeBatch.mock.calls[1]).toEqual(api.addSpaceCodeBatch.mock.calls[0])
  expect(api.refresh).toHaveBeenCalledTimes(1)
})

it('keeps paused codes in the export but excludes them from the printable sheet', async () => {
  await render('me', codes.map(code => ({ ...code, active: code.title === 'Door' })))
  expect(button('Export CSV').textContent).toContain('(2)')
  expect(button('Print sheet').textContent).toContain('(1)')
  expect(host.textContent).toContain('One paused code is excluded')
  enter('Find a code', 'Window')
  expect(button('Print sheet').disabled).toBe(true)
  expect(button('Export CSV').disabled).toBe(false)
  enter('Find a code', 'Door')
  expect(button('Print sheet').disabled).toBe(false)
  expect(host.textContent).not.toContain('One paused code is excluded')
})
