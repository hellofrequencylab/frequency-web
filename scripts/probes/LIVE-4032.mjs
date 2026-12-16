#!/usr/bin/env node
// LIVE-4032: on a phone the view bar folds into one View button and a bottom sheet (Projects redesign
// build brief 2026-12-15, step 8). Exits 1 while the gap stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const f = []
const bar = code('components/work-views/view-bar.tsx')
if (!/className="md:hidden">\s*<Button[\s\S]{0,200}data-view-button/.test(bar)) f.push('a phone gets no single View button')
if (!/className="hidden flex-wrap items-center gap-2 md:flex"/.test(bar)) f.push('the row of pickers still draws on a phone')
if (!/<Dialog open=\{sheet\}[\s\S]{0,120}align="bottom"/.test(bar)) f.push('the View button opens no bottom sheet')
if (!/controls\(`\$\{id\}-sheet`, true\)/.test(bar)) f.push('the sheet does not carry the bar\'s own controls')

const load = code('app/(main)/spaces/[slug]/settings/todos/team-load.tsx')
if (!/flex-col[^"]*md:flex-row/.test(load)) f.push('Team load does not stack on a phone')

if (f.length) {
  console.error(`LIVE-4032 FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4032 ok')
