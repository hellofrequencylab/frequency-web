#!/usr/bin/env node
// LIVE-4064: a slow Projects or Calendar load says which read was slow, in one function-log line.
// Exits 1 while a slow load leaves no trace.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const f = []
const lib = code('lib/perf/slow-read.ts')
if (!/export function slowReadWatch[(<]/.test(lib) || !/\[slow-read\] \$\{label\} \$\{total\}ms/.test(lib)) f.push('nothing times a round of reads by name')
const suite = code('lib/calendar/team-suite.ts')
if (!/slowReadWatch\(`calendar-suite /.test(suite) || !/watch\.time\('todos', /.test(suite) || !/watch\.done\(\)/.test(suite)) f.push('the calendar loader does not time its reads')
const page = code('app/(main)/spaces/[slug]/settings/plans/page.tsx')
if (!/slowReadWatch\(`projects-page /.test(page) || !/watch\.done\(\)/.test(page)) f.push('the Projects page does not time its reads')

if (f.length) {
  console.error('LIVE-4064 FAIL\n' + f.map((x) => ' - ' + x).join('\n'))
  process.exit(1)
}
console.log('LIVE-4064 ok')
