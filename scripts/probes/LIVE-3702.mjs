#!/usr/bin/env node
// LIVE-3702: astrological personality matching, work-based (owner 2026-12-13: "I want
// astrological personality matching"; "work based astrological stuff like north node"). Fails if
// the personality reading, the work reading (North and South Node, Midheaven, 6th and 10th
// houses with rulers) or the pairwise personality match disappear, or if a Venus or Mars pair
// enters the pair reading.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []

const pers = read('lib/astrology/personality.ts')
if (!/export function personalityReading\(/.test(pers)) fails.push('personalityReading is gone')
if (!/export function personalityMatch\(/.test(pers)) fails.push('personalityMatch is gone')

const work = read('lib/astrology/work-reading.ts')
if (!/export function workReading\(/.test(work)) fails.push('workReading is gone')
for (const key of ['northNode', 'southNode', 'midheaven', 'house10', 'house6', 'mercury', 'saturn', 'jupiter', 'drive']) {
  if (!new RegExp(`key: '${key}'|\\['${key}',`).test(work)) fails.push(`the work reading no longer reads ${key}`)
}

const wt = read('lib/astrology/work-together.ts')
const pairs = wt.slice(wt.indexOf('const WORK_PAIRS'), wt.indexOf('\n]\n', wt.indexOf('const WORK_PAIRS')))
if (/'venus'|'mars'/.test(pairs)) fails.push('a Venus or Mars pair entered the pair reading')
if (!/function nodeContacts\(/.test(wt)) fails.push('North Node contacts are gone from the pair reading')

if (fails.length) {
  console.error('LIVE-3702 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3702 ok')
