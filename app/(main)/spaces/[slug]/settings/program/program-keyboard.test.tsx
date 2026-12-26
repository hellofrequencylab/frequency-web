// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The Chapters screen, worked from the keyboard (round 5, then ADR-2041).
//
// Chapter is an automatic badge now (LIVE-4857): the screen is one read-only list, so there is no
// move, hide, note, remove or enrollment control left to drive. What stays true is mounted here
// in a DOM (jsdom) and walked the way a keyboard walks it: every stop is a named link, in reading
// order, and nothing is a control that does nothing.
//
// WHAT IS SIMULATED, plainly: Tab order. jsdom has no Tab key, so `stops()` lists the controls a
// browser would stop at (links, buttons, fields that are not `disabled` and not tabindex -1) in
// document order. The screen's data comes from a faked loadProgramScreen; the real gate and the
// real data layer are in program-chapters.test.tsx. Not a browser and not a screen reader.

type Chapter = { id: string; name: string; slug: string; type: 'in-person' | 'online'; status: string; city: string | null; neighborhood: string | null; latitude: number | null; longitude: number | null; memberCount: number; memberCap: number; distanceKm: number | null }
const io = vi.hoisted(() => ({
  screen: null as unknown as {
    slug: string; brandName: string; locked: boolean; failed: boolean; programUnread: boolean
    program: { id: string; name: string; isActive: boolean; ownerSpaceId: string } | null
    chapters: Chapter[] | null
  },
}))

vi.mock('next/link', async () => {
  const { createElement } = await import('react')
  return { default: ({ href, children, ...rest }: { href: string; children?: unknown }) => createElement('a', { href, ...rest }, children as never) }
})
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not found') }, redirect: (to: string) => { throw new Error(`redirect:${to}`) } }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => null, getMyProfileId: async () => null, isPlatformStaff: async () => false }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { throw new Error('no database in this test') } }))
// The console frame is drawn as its title and back link only, so the stops below are this screen's own.
vi.mock('@/components/templates/console-templates', async () => {
  const { createElement } = await import('react')
  return {
    ConsoleFocusTemplate: ({ title, back, children }: { title: string; back?: { href: string; label: string }; children?: unknown }) =>
      createElement('main', null, back ? createElement('a', { href: back.href }, back.label) : null, createElement('h1', null, title), children as never),
  }
})
vi.mock('./program-screen', async (orig) => ({ ...(await orig<object>()), loadProgramScreen: async () => io.screen }))

import ProgramChaptersPage from './chapters/page'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const chapter = (n: number, name: string, over: Partial<Chapter> = {}): Chapter => ({
  id: `chapter-${n}`, name, slug: name.toLowerCase().replace(/ /g, '-'), type: 'in-person', status: 'active', city: null, neighborhood: null, latitude: null, longitude: null, memberCount: 3, memberCap: 12, distanceKm: null, ...over,
})

let host: HTMLDivElement
let root: Root
async function show() {
  const tree = await ProgramChaptersPage({ params: Promise.resolve({ slug: 'north' }) })
  await act(async () => { root.render(tree) })
}
const nameOf = (el: Element) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim()
const stops = () =>
  [...host.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea')].filter(
    (el) => !(el as HTMLButtonElement).disabled && el.tabIndex !== -1 && el.getAttribute('type') !== 'hidden',
  )

beforeEach(() => {
  io.screen = {
    slug: 'north', brandName: 'Sample Studio North', locked: false, failed: false, programUnread: false,
    program: { id: 'program-north', name: 'North Method', isActive: true, ownerSpaceId: 'space-north' },
    chapters: [chapter(1, 'Chapter One'), chapter(2, 'Chapter Two'), chapter(3, 'Chapter Three')],
  }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('Chapters: a read-only list from the keyboard', () => {
  it('every stop is a named link, in reading order: back, Program settings, then each Chapter', async () => {
    await show()
    expect(stops().every((el) => el.tagName === 'A')).toBe(true)
    expect(stops().map(nameOf)).toEqual(['Program', 'Program settings', 'Chapter One', 'Chapter Two', 'Chapter Three'])
    for (const el of stops()) el.focus()
    expect(document.activeElement && nameOf(document.activeElement)).toBe('Chapter Three')
  })

  it('has nothing to press that would hide, reorder, approve or close', async () => {
    await show()
    expect(host.querySelectorAll('button, input, select, textarea, form')).toHaveLength(0)
    expect(host.querySelectorAll('[aria-disabled]')).toHaveLength(0)
  })

  it('a paused Program says so as a status, with a link to resume, and still lists its Chapters', async () => {
    io.screen.program!.isActive = false
    await show()
    const status = host.querySelector('[role="status"]')
    expect(status?.textContent).toContain('Your Program is paused, so no new Chapters can start.')
    expect([...status!.querySelectorAll('a')].some((a) => a.textContent === 'Program settings' && a.getAttribute('href') === '/spaces/north/settings/program')).toBe(true)
    expect(stops().map(nameOf)).toContain('Chapter One')
    expect(host.querySelectorAll('button')).toHaveLength(0)
  })
})
