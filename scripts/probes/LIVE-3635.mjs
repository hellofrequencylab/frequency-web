#!/usr/bin/env node
// LIVE-3635 (owner 2026-12-11 22:18Z: "Fix the 3 theme issues and any others you find.").
// Consequence: an accent swatch on /themes carries the same name the Create a Space builder gives that colour, so a visitor who
// picks "Olive" on the Designer card and presses Use sees "Olive" picked, not a renamed swatch. Before, three colours had two names:
// Designer #6F7A3E Moss (builder Olive), Designer #4E6E71 Slate (builder Sage), Nocturne #FF8FD2 Rose (builder Orchid, while the
// builder's Rose is a different pink, #F2A0B8). The probe fails while any of the three still reads its old name on /themes.
import { readFileSync } from 'node:fs'

const data = readFileSync('components/frequency/site/pages/themes/kit-showcase/data.ts', 'utf8')
const builder = readFileSync('lib/create-space/preview-site.ts', 'utf8')
const line = (id) => data.split('\n').find((l) => l.includes(`{id:'${id}',`)) ?? ''
const WANT = [['designer', 'Olive', '#6F7A3E'], ['designer', 'Sage', '#4E6E71'], ['nocturne', 'Orchid', '#FF8FD2']]
const bad = []
for (const [id, name, hex] of WANT) {
  if (!line(id).includes(`label:'${name}',hex:'${hex}'`)) bad.push(`/themes ${id} card does not call ${hex} "${name}"`)
  if (!new RegExp(`name: '${name}', fill: '${hex}'`, 'i').test(builder)) bad.push(`the builder no longer calls ${hex} "${name}"`)
}
if (bad.length) {
  console.error(`LIVE-3635 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3635 ok: /themes and the builder give Designer and Nocturne accents one name each')
