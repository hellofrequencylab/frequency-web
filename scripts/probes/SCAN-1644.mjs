#!/usr/bin/env node
// SCAN-1644 (2026-12-17): main's production build failed from #6558 (EMAIL-125) on, because the private
// preview card (lib/og/preview-card.tsx) read public/images/Frequency-Logo-Round-Icon.png from disk, a
// public/ file check:build-fanout does not sanction, so every deploy after it went red. The card now draws
// the sanctioned white mark (lib/og/site-mark.ts) on an ink disc and reads no file of its own.
// Fails on the tree before: the card imported node:fs and read the dark round icon.
import { readFileSync } from 'node:fs'

const bad = []
const src = readFileSync('lib/og/preview-card.tsx', 'utf8')
const code = src.replace(/^\s*\/\/.*$/gm, '')
if (/from ['"]node:fs/.test(code)) bad.push('the preview card reads files from disk itself')
if (/Frequency-Logo-Round-Icon\.png/.test(code)) bad.push('the preview card carries the unsanctioned dark round icon')
if (!/from ['"]@\/lib\/og\/site-mark['"]/.test(code)) bad.push('the preview card does not take its mark from lib/og/site-mark')
if (bad.length) { console.error('SCAN-1644: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1644: the private preview card carries only sanctioned public/ files')
