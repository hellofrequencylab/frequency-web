#!/usr/bin/env node
// LIVE-3300 (owner 2026-12-09, Circles overhaul). The three "How joining works" steps sit in narrow
// cards, so their headings carry their own small size: at the kit's block heading size they wrapped
// onto two or three lines on desktop.
import { readFileSync } from 'node:fs'

const css = readFileSync('app/themes/frequency/site-discover.css', 'utf8')
const m = css.match(/\.blocks\.dd-steps div\.block h3\{[^}]*font-size:(\d+)px/)
if (!m || Number(m[1]) > 20) {
  console.error('LIVE-3300: the joining steps use the full block heading size and wrap in their narrow cards')
  process.exit(1)
}
console.log('LIVE-3300: ok')
