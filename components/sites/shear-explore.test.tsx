// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { HouseHeader } from './house-header'
import { shearNavLinks } from './shear-chrome'

it('keeps Explore navigation separate from its desktop and phone disclosure buttons', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const div = document.createElement('div')
  document.body.append(div)
  const root = createRoot(div)
  const links = shearNavLinks([
    { label: 'Practitioners', href: '/practitioners' },
    { label: 'Collective map', href: '/map', current: true },
    { label: 'Visit', href: '/visit' },
  ], '/', null, true)
  const click = (selector: string) => act(async () => { div.querySelector<HTMLButtonElement>(selector)!.click() })
  const more = 'button[aria-label="Explore menu"]'
  try {
    await act(async () => root.render(
      <HouseHeader brandName="Collective" homeHref="/" links={links} skinned logoMode="name"
        adminLinks={null} cta={null} logoUrl={null} />
    ))
    expect(div.querySelector('.hs-nav a[href="/map"][aria-current="page"]')?.textContent).toBe('Explore')
    expect(div.querySelectorAll('.hs-nav a')).toHaveLength(1)
    const toggle = '.hs-nav ' + more
    await click(toggle)
    expect(div.querySelector(toggle)?.getAttribute('aria-expanded')).toBe('true')
    expect(div.querySelector('.hs-mega-links a[href="/map"] .hs-mega-label')?.textContent).toBe('Map')
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(div.querySelector('.hs-mega')).toBeNull()
    await click('.hs-menu-button')
    const phone = '.hs-menu-panel ' + more
    expect(div.querySelector('.hs-menu-split > a[href="/map"]')?.textContent).toBe('Explore')
    expect(div.querySelector(phone)?.getAttribute('aria-expanded')).toBe('false')
    await click(phone)
    expect(div.querySelector('.hs-menu-split > div:not([hidden]) a[href="/map"]')?.textContent).toBe('Map')
    expect(div.querySelector('.hs-menu-split a[href="/practitioners"]')).toBeTruthy()
    await click(phone)
    expect(div.querySelector('.hs-menu-split > div[hidden]')).toBeTruthy()
  } finally {
    await act(async () => root.unmount())
    div.remove()
    vi.unstubAllGlobals()
  }
})
