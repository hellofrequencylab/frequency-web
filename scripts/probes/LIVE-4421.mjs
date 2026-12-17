#!/usr/bin/env node
// LIVE-4421: Celestial's sample Spotlight shows a person in its avatar (a guest at the spring table), not a grey close-up of
// candles that reads as an empty frame at avatar size.
import { readFileSync } from 'node:fs'

const src = readFileSync('lib/spotlight/house-kit-content.ts', 'utf8')
const entry = src.slice(src.indexOf('  celestial: {'), src.indexOf('const SAMPLE_OPENINGS'))
const portrait = /portrait: '([^']+)'/.exec(entry)?.[1] ?? ''
if (!/\/sites\/celestial-table\/photos\/spring-garden\.jpg$/.test(portrait)) {
  console.error(`LIVE-4421 FAIL: the Celestial Spotlight avatar is ${portrait || 'missing'}, not a guest at the table`)
  process.exit(1)
}
console.log('LIVE-4421 ok: the Celestial Spotlight avatar shows a guest')
