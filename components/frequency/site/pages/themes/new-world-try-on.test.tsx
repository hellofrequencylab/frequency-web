// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import manifest from '@/lib/themes/manifests/new-world.manifest.json'
import { NEW_WORLD_KIT_INDEX } from '@/lib/sites/kits/new-world-profile-index'
import { NEW_WORLD_OWN_LOOK, NEW_WORLD_TRY_KITS, NEW_WORLD_TRY_LOOKS } from '@/lib/themes/new-world-try-on'
import { NewWorldTryOn } from './new-world-try-on'

// eslint-disable-next-line @next/next/no-img-element -- a test stand-in for next/image
vi.mock('next/image', () => ({ default: (p: { src: string; alt: string }) => <img src={p.src} alt={p.alt} /> }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function mount() {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  act(() => root.render(<NewWorldTryOn kits={NEW_WORLD_TRY_KITS} looks={NEW_WORLD_TRY_LOOKS} own={NEW_WORLD_OWN_LOOK} photo={{ src: '/p.webp', alt: 'A circle at sunrise' }} />))
  const radios = (label: string) => [...host.querySelectorAll<HTMLButtonElement>(`[role="radiogroup"][aria-label="${label}"] [role="radio"]`)]
  const state = () => host.querySelector('.nwf-tryon')!
  const themed = () => [...host.querySelectorAll('.nwf-sfv[data-house-theme="new-world"]')]
  return { host, radios, state, themed, done: () => { act(() => root.unmount()); host.remove() } }
}

describe('the New World try-on (BLD-214B)', () => {
  it('reads the seven live kits, their functions and the four manifest Looks', () => {
    expect(NEW_WORLD_TRY_KITS.map((k) => k.name)).toEqual(NEW_WORLD_KIT_INDEX.map((k) => k.label))
    expect(NEW_WORLD_TRY_KITS.map((k) => k.who)).toEqual(NEW_WORLD_KIT_INDEX.map((k) => k.description))
    expect(NEW_WORLD_TRY_LOOKS.map((l) => l.label)).toEqual(manifest.editor.looks.map((l) => l.label))
    // The kits differ in what they switch on: Hosts has a shop and no plans, Your place the other way round.
    const fns = (id: string) => NEW_WORLD_TRY_KITS.find((k) => k.id === id)!.functions.map((f) => f.id)
    expect(fns('hosts')).toContain('shop')
    expect(fns('hosts')).not.toContain('plans')
    expect(fns('general')).toContain('plans')
    expect(fns('general')).not.toContain('shop')
    for (const k of NEW_WORLD_TRY_KITS) expect(k.functions.find((f) => f.id === 'events')?.label).toBe("What's Happening")
  })

  it('opens on the first kit, the theme register and no Look', () => {
    const t = mount()
    try {
      expect(t.radios('Kit').map((b) => b.textContent)).toEqual(NEW_WORLD_KIT_INDEX.map((k) => k.label))
      expect(t.radios('Kit').map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false'])
      expect(t.state().getAttribute('data-register')).toBe(manifest.editor.dials.register.default)
      expect(t.state().getAttribute('data-look')).toBe('own')
      expect(t.radios('Look').every((b) => b.getAttribute('aria-checked') === 'false')).toBe(true)
      expect(t.themed()).toHaveLength(3)
    } finally { t.done() }
  })

  it('switching to Day repaints every themed preview, and a kit changes the line, the chips and the sample', () => {
    const t = mount()
    try {
      act(() => t.radios('Night or Day')[1]!.click())
      expect(t.state().getAttribute('data-register')).toBe('day')
      expect(t.themed().map((el) => el.getAttribute('data-th'))).toEqual(['day', 'day', 'day'])
      const before = t.host.querySelector('.nwf-fns')!.textContent
      act(() => t.radios('Kit')[3]!.click())
      const hosts = NEW_WORLD_TRY_KITS[3]!
      expect(t.host.querySelector('.nwf-kitline')!.textContent).toContain(hosts.who)
      expect(t.host.querySelector('.nwf-fns')!.textContent).not.toBe(before)
      expect(t.host.querySelector('.nwf-sfbar')!.textContent).toBe(hosts.sample.name)
      // The register holds while the kit changes: a kit never sets colour or type.
      expect(t.state().getAttribute('data-register')).toBe('day')
    } finally { t.done() }
  })

  it('a Look sets the register and the dials, and picking it again returns to the theme own', () => {
    const t = mount()
    try {
      const paper = NEW_WORLD_TRY_LOOKS.findIndex((l) => l.id === 'paper')
      act(() => t.radios('Look')[paper]!.click())
      expect(t.state().getAttribute('data-look')).toBe('paper')
      expect(t.state().getAttribute('data-register')).toBe('day')
      expect(t.themed()[0]!.getAttribute('data-site-corners')).toBe('square')
      expect(t.themed()[0]!.getAttribute('data-type')).toBe('editorial')
      expect(t.radios('Look')[paper]!.textContent).toContain('Chosen')
      act(() => t.radios('Look')[paper]!.click())
      expect(t.state().getAttribute('data-look')).toBe('own')
      expect(t.themed()[0]!.getAttribute('data-site-corners')).toBe(NEW_WORLD_OWN_LOOK.corners)
      // Night or Day by hand also clears a chosen Look.
      act(() => t.radios('Look')[paper]!.click())
      act(() => t.radios('Night or Day')[0]!.click())
      expect(t.state().getAttribute('data-look')).toBe('own')
      expect(t.state().getAttribute('data-register')).toBe('night')
    } finally { t.done() }
  })
})
