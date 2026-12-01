#!/usr/bin/env node
// Projects, simplified (owner 2026-12-01: "fully simplify and clarify"; audit rulings of 23:01Z).
// One probe per row of the simplify build. Exits 1 while the gap stands.
// Usage: node scripts/probes/projects-simplify-2026-12-01.mjs SCAN-1436
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PAGE = 'app/(main)/spaces/[slug]/settings/plans/page.tsx'
const PLACE = 'app/(main)/spaces/[slug]/settings/plans/plans-place.tsx'

const PROBES = {
  // The Projects page leads with projects: no team workload strip above it, one word ("Type") for what a
  // project is, and a page line that fits every type, not only events.
  'SCAN-1436': () => {
    const f = []
    const page = code(PAGE)
    const place = code(PLACE)
    if (/WorkloadStrip/.test(page)) f.push('the team workload strip still sits above Projects (it lives on Today)')
    if (/first Pencil to opening night/.test(page)) f.push('the page line still describes only events')
    if (/>\s*Kind\s*</.test(place) || /aria-label="Kind of project"/.test(place)) f.push('the page still says "Kind" where the rest of Projects says "Type"')
    if (!/<WorkloadStrip /.test(code('app/(main)/spaces/[slug]/settings/today/page.tsx'))) f.push('Today lost the team workload')
    return f
  },
}

const id = process.argv[2]
if (!id || !PROBES[id]) {
  console.error(`usage: node scripts/probes/projects-simplify-2026-12-01.mjs <${Object.keys(PROBES).join('|')}>`)
  process.exit(2)
}
const f = PROBES[id]()
if (f.length) {
  console.error(`${id} FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log(`${id} ok`)
