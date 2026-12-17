import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { studioLeaf } from '@/lib/nav/studio'
import { ONBOARDING_HOME, TRACKS } from './contract'
import { readTaskSettings } from './lesson-task'
import { BLOCKS, blockTasks, CUT_TASKS, TASKS, taskSettings } from './tasks'

const APP = path.join(process.cwd(), 'app')

/** Every page under app/ as URL segments: route groups dropped, parallel-route slots skipped. */
function pageRoutes(dir = APP, segs: string[] = [], out: string[][] = []): string[][] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isFile() && e.name === 'page.tsx') out.push(segs)
    if (!e.isDirectory() || e.name.startsWith('@') || e.name.startsWith('_')) continue
    pageRoutes(path.join(dir, e.name), /^\(.*\)$/.test(e.name) ? segs : [...segs, e.name], out)
  }
  return out
}
const ROUTES = pageRoutes()

/** Does an in-app href land on a real page? {sandbox} and {handle} stand in for one dynamic segment. */
function resolves(href: string): boolean {
  const parts = href.split(/[?#]/)[0].split('/').filter(Boolean)
  return ROUTES.some((route) => {
    const catchAll = route.findIndex((s) => s.startsWith('[...') || s.startsWith('[[...'))
    if (catchAll === -1 && route.length !== parts.length) return false
    if (catchAll !== -1) return false // a catch-all is the not-found net, never a tour target
    return route.every((s, i) => (s.startsWith('[') ? !!parts[i] : s === parts[i]))
  })
}

describe('team onboarding tasks', () => {
  it('keeps 145 of the old 165 tasks as sections, the other 20 cut on purpose', () => {
    expect(TASKS).toHaveLength(145)
    expect(CUT_TASKS).toHaveLength(20)
    expect(TASKS.filter((t) => CUT_TASKS.includes(t.key))).toEqual([])
    expect(new Set(TASKS.map((t) => t.key)).size).toBe(TASKS.length)
  })

  it('every task sits in exactly one study block, and every block names only real tasks', () => {
    const placed = BLOCKS.flatMap((b) => b.sections)
    expect([...placed].sort()).toEqual(TASKS.map((t) => t.key).sort())
    for (const b of BLOCKS) expect(blockTasks(b).map((t) => t.key)).toEqual(b.sections)
  })

  it('6 categories of 32 study blocks, numbered in order, each 3 to 7 sections long', () => {
    expect(BLOCKS).toHaveLength(32)
    expect(TRACKS.map((t) => BLOCKS.filter((b) => b.track === t.slug).length)).toEqual([7, 5, 6, 7, 3, 4])
    for (const track of TRACKS) {
      const keys = BLOCKS.filter((b) => b.track === track.slug).map((b) => b.key)
      expect(keys).toEqual(keys.map((_, i) => `${track.code}.${i + 1}`))
    }
    for (const b of BLOCKS) {
      expect(b.sections.length, b.key).toBeGreaterThanOrEqual(3)
      expect(b.sections.length, b.key).toBeLessThanOrEqual(7)
      expect(b.title).not.toMatch(/—/)
    }
  })

  it('the old Track A fills whole blocks, so a finished Track A finishes them (ticks carry over)', () => {
    const a = BLOCKS.filter((b) => b.sections.some((k) => /^A\d/.test(k)))
    for (const b of a) expect(b.sections.every((k) => /^A\d/.test(k)), b.key).toBe(true)
    expect(a.flatMap((b) => b.sections)).toHaveLength(10)
  })

  it('an auto task names its own key as its proof, and nothing else carries one', () => {
    for (const t of TASKS) expect(t.proof).toBe(t.check === 'auto' ? t.key : undefined)
  })

  it('every task is version 1, verified, and has words to start from', () => {
    for (const t of TASKS) {
      expect(t.version).toBe(1)
      expect(t.verifiedOn).toBe('2026-12-14')
      expect(t.title.trim()).not.toBe('')
      expect(t.build.trim()).not.toBe('')
      expect(`${t.title}${t.build}${t.play ?? ''}`).not.toMatch(/—/)
    }
  })

  it('every tour and sandbox link lands on a real page', () => {
    const hrefs = TASKS.flatMap((t) => [t.tourHref, t.sandboxHref ?? '']).filter(Boolean)
    for (const h of hrefs) expect(h.startsWith('/')).toBe(true)
    const missing = [...new Set(hrefs.filter((h) => !resolves(h)))]
    // The onboarding home page itself ships with the home-and-progress PR (LIVE-3788); every other link resolves today.
    expect(missing.filter((h) => h !== ONBOARDING_HOME)).toEqual([])
  })

  it('never tours a short link (opening one logs a scan)', () => {
    for (const t of TASKS) expect(t.tourHref).not.toMatch(/^\/(q|s)\//)
  })

  it('names a real feature: an admin leaf, a Space settings screen, a route, or a primer', () => {
    for (const t of TASKS) {
      const [kind, name] = [t.feature.slice(0, t.feature.indexOf(':')), t.feature.slice(t.feature.indexOf(':') + 1)]
      expect(['admin', 'space', 'route', 'primer'], t.key).toContain(kind)
      if (kind === 'admin') expect(studioLeaf(name), `${t.key} ${t.feature}`).toBeTruthy()
      if (kind === 'space') expect(existsSync(path.join(APP, '(main)/spaces/[slug]/settings', name, 'page.tsx')), `${t.key} ${t.feature}`).toBe(true)
      if (kind === 'route' && name !== ONBOARDING_HOME) expect(resolves(name.replace(/\[[^\]]+\]/g, 'x')), `${t.key} ${t.feature}`).toBe(true)
      // A task with no screen is a primer; a primer may still point at a page that helps.
      if (!t.tourHref) expect(kind, t.key).toBe('primer')
    }
  })

  it('the A7 task opens the onboarding home, where the sandbox is made', () => {
    expect(TASKS.find((t) => t.key === 'A7')?.tourHref).toBe(ONBOARDING_HOME)
  })

  it('what the sync writes reads back as the same block; a block is Auto when any section is', () => {
    for (const b of BLOCKS) {
      const written = taskSettings(b)
      expect(readTaskSettings({ onboarding: written })).toEqual(written)
      expect(written.check).toBe(blockTasks(b).some((t) => t.check === 'auto') ? 'auto' : 'self')
      for (const s of written.sections) expect(s.proof).toBe(TASKS.find((t) => t.key === s.key)?.proof)
    }
  })
})
