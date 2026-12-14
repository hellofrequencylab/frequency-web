import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { studioLeaf } from '@/lib/nav/studio'
import { ONBOARDING_HOME, TRACKS } from './contract'
import { readTaskSettings } from './lesson-task'
import { TASKS, taskSettings } from './tasks'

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
  it('has all 165 tasks, in the plan\'s per-track counts', () => {
    expect(TASKS).toHaveLength(165)
    const counts = TRACKS.map((t) => TASKS.filter((x) => x.track === t.slug).length)
    expect(counts).toEqual([10, 22, 22, 12, 12, 14, 12, 13, 14, 11, 15, 8])
  })

  it('keys are unique and numbered in order within their track', () => {
    expect(new Set(TASKS.map((t) => t.key)).size).toBe(TASKS.length)
    for (const track of TRACKS) {
      const keys = TASKS.filter((t) => t.track === track.slug).map((t) => t.key)
      const sep = track.code.length > 1 ? '.' : ''
      expect(keys).toEqual(keys.map((_, i) => `${track.code}${sep}${i + 1}`))
    }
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

  it('what the sync writes reads back as the same task', () => {
    for (const t of TASKS) {
      const written = taskSettings(t)
      expect(readTaskSettings({ onboarding: written })).toEqual(written)
      expect(written).not.toHaveProperty('title')
      expect(written).not.toHaveProperty('build')
    }
  })
})
