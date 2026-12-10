#!/usr/bin/env node
// LIVE-3436 (owner 2026-12-10: "make sure ... every theme kit has all of its parts"). Consequence: the website editor's
// Theme tab offers starter kits on New World (the default look), Services, CyberWitch, Mindless and Honey, whose kits all
// had loaders but were never listed, so the tab showed none.
import { readFileSync } from 'node:fs'

const src = readFileSync('components/sites/editor/kit-library.tsx', 'utf8')
const want = { NewWorld: 'NEW_WORLD_KIT_INDEX', Services: 'SERVICES_KIT_INDEX', CyberWitch: 'CYBERWITCH_KIT_INDEX', Mindless: 'MINDLESS_KIT_INDEX', FreeHuman: 'FREE_HUMAN_PROFILE_KIT_INDEX' }
const bad = Object.entries(want).filter(([t, idx]) => !new RegExp(`\\b${t}: ${idx}\\b`).test(src)).map(([t]) => `${t} lists no starter kits`)
if (!/\(\(theme && OWN_INDEX\[theme\]\) \|\| KIT_INDEX\)/.test(src)) bad.push('starterKits does not read the per-theme index')
if (bad.length) {
  console.error(`LIVE-3436 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3436 ok: every public theme offers its starter kits in the editor')
