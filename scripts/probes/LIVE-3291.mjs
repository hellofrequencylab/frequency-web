#!/usr/bin/env node
// LIVE-3291 (owner 2026-12-09: "Add these to the appropriate starter circle"). Pins the consequence:
// every Starter Circle cover the owner supplied ships with the site as a light photo, named by the
// Starter's slug, so circle_templates.image_url can point at /images/starter-circles/<slug>.jpg.
import { existsSync, statSync } from 'node:fs'

const SLUGS = ['the-reading-room', 'compound', 'game-night', 'run-club', 'the-trailhead', 'still', 'the-deep-end', 'the-makers', 'sound', 'the-writers-room', 'pickup', 'the-table']
const bad = []
for (const s of SLUGS) {
  const p = `public/images/starter-circles/${s}.jpg`
  if (!existsSync(p)) bad.push(`${p} is missing`)
  else if (statSync(p).size > 400_000) bad.push(`${p} is over 400 KB`)
}
if (bad.length) {
  console.error('LIVE-3291: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3291: ok')
