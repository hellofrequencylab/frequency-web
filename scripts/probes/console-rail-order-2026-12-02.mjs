#!/usr/bin/env node
// Console rail and Projects chips (owner 2026-12-02: "Move Overview under today and before calendar" and
// "I want projects to have category sorting (All | To Do | Events | Deals)"). Exits 1 while the gap stands.
// Usage: node scripts/probes/console-rail-order-2026-12-02.mjs SCAN-1552
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PROBES = {
  'SCAN-1552': () => {
    const f = []
    const consoleCode = code('components/frequency/admin/admin-console.tsx')
    if (!/return \[first, overview, \.\.\.after, \.\.\.rest\]/.test(consoleCode)) f.push('the admin rail does not put Overview right under Today, above Calendar')
    if (!/const items = adminRail\(places, adminNavItems\(/.test(consoleCode)) f.push('the admin console does not draw its rail through adminRail')
    const test = code('components/frequency/admin/nav-model.test.ts')
    if (!test.includes("['Today', 'Overview', 'Calendar', 'Projects', 'Community']")) f.push('no test pins Today, Overview, Calendar, Projects')
    const model = code('lib/calendar/plans-place.ts')
    const labels = [...model.matchAll(/\{ key: '[a-z]+', label: '([^']+)', targets:/g)].map((m) => m[1])
    if (labels.join(', ') !== 'All, To Do, Events, Deals') f.push(`the Projects chips read ${labels.join(', ')}, not All, To Do, Events, Deals`)
    if (!/RETIRED_CHIPS = \['other'/.test(model)) f.push("an older ?kind=other link no longer lands on To Do")
    return f
  },
}

const id = process.argv[2]
if (!id || !PROBES[id]) {
  console.error(`usage: node scripts/probes/console-rail-order-2026-12-02.mjs <${Object.keys(PROBES).join('|')}>`)
  process.exit(2)
}
const f = PROBES[id]()
if (f.length) {
  console.error(`${id} FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log(`${id} ok`)
