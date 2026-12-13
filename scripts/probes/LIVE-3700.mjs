#!/usr/bin/env node
// LIVE-3700: the Onesky port. Frequency computes the full birth sky (all planets, the true Node,
// the Ascendant and Midheaven, the Human Design Design side) on astronomy-engine behind the one
// ephemeris seam, derives Human Design and the Chinese year from it, and reads two people through
// a work-together lens that carries no romance pair. Fails if the Swiss Ephemeris (AGPL) comes
// in, if the seam gains an importer, if the Human Design tables lose a gate or a channel, if a
// Venus pair enters the work lens, or if the Swiss Ephemeris fixtures leave the tests.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []

const pkg = read('package.json')
if (/"(sweph|swisseph|@swisseph\/[^"]+)"/.test(pkg)) fails.push('package.json depends on the Swiss Ephemeris (AGPL); port the math to astronomy-engine instead')

const chart = read('lib/astrology/chart.ts')
if (!/export function computeBirthSky\(/.test(chart)) fails.push('lib/astrology/chart.ts no longer exports computeBirthSky')
if (!/GeoMoonState/.test(chart)) fails.push('the true (osculating) Node is gone from chart.ts')

for (const f of ['sky-data', 'human-design', 'chinese-zodiac', 'work-together']) {
  const p = `lib/astrology/${f}.ts`
  if (!existsSync(p)) { fails.push(`${p} is missing`); continue }
  if (/from\s+['"]astronomy-engine['"]/.test(read(p))) fails.push(`${p} imports the ephemeris; only chart.ts may`)
}

const hd = read('lib/astrology/human-design.ts')
const wheel = hd.slice(hd.indexOf('const GATE_WHEEL'), hd.indexOf(']', hd.indexOf('const GATE_WHEEL')))
const gates = (wheel.match(/\b\d{1,2}\b/g) ?? []).map(Number).filter((n) => n >= 1 && n <= 64)
if (new Set(gates).size !== 64) fails.push(`the Human Design gate wheel has ${new Set(gates).size} distinct gates, not 64`)
const chans = hd.slice(hd.indexOf('export const CHANNELS'), hd.indexOf('\n]\n', hd.indexOf('export const CHANNELS')))
if ((chans.match(/\[\d+, \d+\]/g) ?? []).length !== 36) fails.push('the Human Design channel table is not 36 channels')
if (!/export function pairHumanDesign\(/.test(hd)) fails.push('Human Design pairing is gone')

const wt = read('lib/astrology/work-together.ts')
const pairs = wt.slice(wt.indexOf('const WORK_PAIRS'), wt.indexOf('\n]\n', wt.indexOf('const WORK_PAIRS')))
if (!pairs.length) fails.push('WORK_PAIRS not found in work-together.ts')
if (/'venus'/.test(pairs)) fails.push('a Venus pair entered the work-together lens (owner 2026-12-13: no romantic matching on the Team tab)')

const tests = read('lib/astrology/birth-sky.test.ts')
if ((tests.match(/iso: '\d{4}-/g) ?? []).length < 4) fails.push('birth-sky.test.ts lost its Swiss Ephemeris reference fixtures')

if (fails.length) {
  console.error('LIVE-3700 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3700 ok')
