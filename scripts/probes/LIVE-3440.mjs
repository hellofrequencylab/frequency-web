#!/usr/bin/env node
// LIVE-3440 (owner 2026-12-10: "every theme kit has all of its parts"). Consequence: a member can pick Travel for their
// Spotlight, and picking the Travel theme for a Space writes the owner's Spotlight too (apply-mega-theme reads
// THEME_PRESETS by id). Before, Travel was public (LIVE-3245) but had no Spotlight preset, so neither happened.
import { readFileSync } from 'node:fs'

const src = readFileSync('lib/spotlight/theme.ts', 'utf8')
const presets = src.slice(src.indexOf('export const THEME_PRESETS'))
if (!/\{ id: 'travel', label: 'Travel', theme: surfacePreset\('travel'/.test(presets)) {
  console.error('LIVE-3440 FAIL\n  THEME_PRESETS has no Travel preset read from the Travel surface')
  process.exit(1)
}
console.log('LIVE-3440 ok: Travel is a Spotlight preset')
