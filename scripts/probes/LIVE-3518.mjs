#!/usr/bin/env node
// LIVE-3518 (owner 2026-12-11, user flow fix 9): Launch Your Business asks for the name before it offers 12 looks and
// 9 accents. Fails on the tree before: both rows showed on the first screen, before a single word was typed.
import { readFileSync } from 'node:fs'
const dir = 'components/frequency/site/pages/create-space/'
const look = readFileSync(dir + 'create-space-look.tsx', 'utf8')
const studio = readFileSync(dir + 'create-space-studio.tsx', 'utf8')
const bad = []
if (!/looks = true \}: LookRowsProps/.test(look) || !/\{looks \? <>/.test(look)) bad.push('the look rows cannot be held back')
if (!/<LookRows looks=\{draft\.done\.name \|\| draft\.kitChosen\}/.test(studio)) bad.push('the builder shows the looks before a name is in')
if (bad.length) { console.error(`LIVE-3518 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3518 ok: the builder asks for the name before the looks.')
