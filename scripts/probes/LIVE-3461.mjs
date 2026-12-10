#!/usr/bin/env node
// LIVE-3461 (owner 2026-12-10: "do we have a Celestial Table circle? That's supposed to be a program."; card:
// Frequency's, like Meld). Pins the consequence in code: The Celestial Table is a house Program with its own
// Space, home Circle and Starter, and every Circle on its Space sorts as a House Circle, not a Business one.
import { readFileSync } from 'node:fs'

const r = (p) => readFileSync(p, 'utf8')
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
const bad = []

const house = code(r('lib/programs/house-programs.ts'))
const row = house.match(/\{ name: 'Celestial Table',[^}]+\}/)?.[0]
if (!row) bad.push('Celestial Table is not set up as a house Program')
else for (const part of ['channelSlug', 'spaceSlug', 'homeCircleSlug', 'starterSlug']) {
  if (!row.includes(`${part}: 'celestial-table'`)) bad.push(`Celestial Table is missing its ${part}`)
}
const kind = code(r('lib/circles/kind.ts'))
const spaces = kind.match(/HOUSE_PROGRAM_SPACE_SLUGS[^=]*=\s*\[([^\]]*)\]/)?.[1] ?? ''
if (!spaces.includes("'celestial-table'")) bad.push('Circles on the Celestial Table Space do not sort as House Circles')

if (bad.length) {
  console.error(`LIVE-3461 FAIL:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3461 ok: The Celestial Table is a house Program')
