// @vitest-environment jsdom
import { act } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { ToolDirectory } from './directory'

vi.mock('next/link', () => ({ default: 'a' }))

it('uses a task typed before the search field becomes interactive and still clears it', async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const host = document.createElement('div')
  host.innerHTML = renderToString(<ToolDirectory />)
  document.body.append(host)
  const field = host.querySelector<HTMLInputElement>('input[type="search"]')!
  field.value = 'QR code generator'
  const root = await act(async () => hydrateRoot(host, <ToolDirectory />))
  try {
    expect(field.value).toBe('QR code generator')
    expect(host.querySelector('article')?.textContent).toContain('QR Studio')
    const clear = Array.from(host.querySelectorAll('button')).find(b => b.textContent === 'Show all')
    await act(async () => clear!.click())
    expect(field.value).toBe('')
    expect(host.querySelectorAll('article')).toHaveLength(27)
  } finally {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
