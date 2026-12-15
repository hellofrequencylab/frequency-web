#!/usr/bin/env node
// JRN-040 (owner 2026-12-15, Journey rebuild, Library): on the JOURNEY_V3 switch the Library is Up
// next for the last Journey touched, then one card per Journey, and every card says what's left from
// the one shared count. Fails when the rebuilt Library is not behind the switch, forks its own
// progress (a percentage, a ring), draws the dock, or loses the day a week opens.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-040: ${m}`); process.exit(1) }
const code = (s) => s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')

const page = read('app/(main)/journeys/library/page.tsx')
if (!/if \(journeyV3Enabled\(asWebRole\(viewer\?\.web_role\)\)\) return <LibraryBody /.test(page)) fail('the Library page does not hand staff and JOURNEY_V3 members the rebuilt Library.')

const body = code(read('components/journey/v3/library-body.tsx'))
if (!body) fail('components/journey/v3/library-body.tsx is missing.')
if (!/<UpNext\b/.test(body)) fail('the rebuilt Library does not open on Up next.')
if (!/<WhatsLeftLine left=\{j\.whatsLeft\}/.test(body)) fail('a Library card does not read the shared what\'s-left count.')
if (/percent\}|ProgressRing|JourneyDock|mc-segs/.test(body)) fail('the rebuilt Library shows a percentage, a ring, a second bar or the dock.')
if (/\b(locked|unlock|overdue|behind|failed)\b/i.test(body)) fail('the rebuilt Library uses a word the design rules out (locked, unlock, overdue, behind, failed).')

const line = code(read('components/journey/v3/whats-left-line.tsx'))
if (!/whatsLeftLine\(left, unit\)/.test(line)) fail('the what\'s-left line writes its own words instead of whatsLeftLine.')
if (!/opens \$\{opensDay\(opensAt\)\}/.test(line)) fail('a week that has not opened does not say the day it opens.')

const progress = read('lib/journeys/progress.ts')
if (!/opensAt: !tree\.complete && lock\?\.locked/.test(progress)) fail('Library progress does not carry the day the next week opens.')
