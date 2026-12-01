import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isConsoleRoute } from '@/lib/nav/console-route'

// LIVE-2633 (owner, 2026-12-01: "we don't need the vault footer menu on the console pages"). The Vault tab
// (the Vera orb + the streak, Zaps and Gems pill) is the foot of the member's right rail. A console route
// (Admin console, a Space's manage / CRM / settings / calendar) runs in edge mode with no rails, and it used
// to re-mount that tab in a fixed bottom-right corner dock. These pins keep it off every console page while
// the member pages keep it on the right rail.
const layout = readFileSync(new URL('./rail-layout.tsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../../../../app/themes/frequency/members-shell.css', import.meta.url), 'utf8')

describe('console pages carry no Vault dock', () => {
  it('never re-mounts the right rail tab outside the rail', () => {
    expect(layout).not.toContain('fqm-console-dock')
    // The tab renders exactly once: at the foot of the right rail aside.
    expect(layout.match(/\{right\.tab\}/g)).toHaveLength(1)
    const aside = layout.slice(layout.indexOf('className="fqm-rail fqm-rail-r"'))
    expect(aside.slice(0, aside.indexOf('</aside>'))).toContain('{right.tab}')
  })

  it('keeps the right rail (and so the tab) off every console route', () => {
    expect(layout).toMatch(/const edge = [^\n]*isConsoleRoute\(pathname\)/)
    expect(layout).toMatch(/const showR = !edge &&/)
  })

  it('drops the corner dock styles', () => {
    expect(css).not.toContain('fqm-console-dock')
  })

  it('counts the console pages Daniel named as console routes, and member pages as not', () => {
    for (const p of ['/admin', '/admin/people', '/spaces/heart-on-fire/settings/calendar', '/spaces/heart-on-fire/manage', '/spaces/heart-on-fire/crm']) {
      expect(isConsoleRoute(p)).toBe(true)
    }
    for (const p of ['/feed', '/events', '/spaces/heart-on-fire', '/crew']) {
      expect(isConsoleRoute(p)).toBe(false)
    }
  })
})
