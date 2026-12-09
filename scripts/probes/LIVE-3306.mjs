#!/usr/bin/env node
// LIVE-3306 (owner 2026-12-09): Meld is a house program with its own `meld` Space, like Mindless,
// MoFlow, Hearts on Fire and Wildheart, so every Circle that Space owns sorts on the House shelf.
import { readFileSync } from 'node:fs'

const kind = readFileSync('lib/circles/kind.ts', 'utf8')
if (!/HOUSE_PROGRAM_SPACE_SLUGS[^\n]*'meld'/.test(kind)) {
  console.error('LIVE-3306: the meld Space is not a house program Space in lib/circles/kind.ts')
  process.exit(1)
}
console.log('LIVE-3306 ok')
