#!/usr/bin/env node
// SCAN-1590: the Circles index pulse reads only event columns anon and authenticated may SELECT.
// `events.location` is not column-granted (SEC-049), so naming it failed the whole read with 42501 and
// /circles + /discover/circles lost their meetup ordering (13 runtime errors 12-09).
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/circles/index-pulse.ts', 'utf8')
const m = src.match(/const COLUMNS = '([^']*)'/)
const bad = []
if (!m) bad.push('no COLUMNS literal')
else if (/\blocation\b/.test(m[1])) bad.push('COLUMNS names events.location, which anon/authenticated cannot read')
if (!/createPublicClient\(\)/.test(src)) bad.push('the public path no longer uses the anon client (probe premise changed)')
if (bad.length) { console.error('SCAN-1590: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1590: ok')
