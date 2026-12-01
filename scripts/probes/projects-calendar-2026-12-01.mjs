#!/usr/bin/env node
// Projects and the calendar as one (owner 2026-12-01: "seamless interplay between the calendar and
// projects / to do, with assignable and tagable users"; ADR-2001). Exits 1 while the gap stands.
// Usage: node scripts/probes/projects-calendar-2026-12-01.mjs SCAN-1412
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PROBES = {
  // A deal's close date opens the same side drawer, and the note boxes say how to tag someone.
  'SCAN-1412': () => {
    const f = []
    if (!/dealDrawerHref\(/.test(code('lib/calendar/due-dates-store.ts'))) f.push("a deal's close date on the calendar still opens the full deal page, not the drawer")
    if (!/settings\/plans\?kind=deals&deal=/.test(code('lib/crm/deal-href.ts'))) f.push('there is no address for a deal in the Projects drawer')
    if (!/Type @ to tag someone/.test(code('app/(main)/spaces/[slug]/settings/calendar/plan-drawer.tsx'))) f.push('the project and to-do notes do not say how to tag someone')
    return f
  },
}

const id = process.argv[2]
if (!id || !PROBES[id]) {
  console.error(`usage: node scripts/probes/projects-calendar-2026-12-01.mjs <${Object.keys(PROBES).join('|')}>`)
  process.exit(2)
}
const f = PROBES[id]()
if (f.length) {
  console.error(`${id} FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log(`${id} ok`)
