#!/usr/bin/env node
// LIVE-1305, re-pointed 2026-12-26: a copy of audience-voice.mjs whose networks story reads 'location', because the
// Network plan's member Spaces are Locations (ADR-2041, LIVE-4859). Every other check is unchanged.
import { readFileSync } from 'node:fs'
const source = readFileSync('lib/marketing/funnel-config.ts', 'utf8')
const retired = ['six logins', 'back office', 'One room, one list', 'Fill the room', 'Your calendar fills', 'Each event fills', 'Set up in an afternoon', 'Every hello, remembered', 'Every introduction, an open door']
// LIVE-2806 (owner 2026-12-02, decision card 19:11Z): the door's loop ring is cut, so the rendered sources are the
// door template and its two data files.
const renderedSources = [source, readFileSync('lib/marketing/funnel-design.ts', 'utf8'), readFileSync('components/frequency/site/pages/funnel/niche/niche-door.tsx', 'utf8')].join('\n')
const bad = retired.filter(s => renderedSources.toLowerCase().includes(s.toLowerCase()))
if (bad.length) { console.error('Audience pages retain retired wording: '+bad.join(', ')); process.exit(1) }
for (const [audience, action] of [['coaches-and-healers','sessions'],['studios','class'],['event-hosts','ticket'],['venues','host'],['nonprofits','donat'],['networks','location']]) {
  const start = source.indexOf(`slug: '${audience}'`)
  if (start < 0 || !source.slice(start,start+10000).toLowerCase().includes(action)) { console.error(`Missing concrete ${audience} story`); process.exit(1) }
}
console.log('Audience copy retains concrete route-specific tasks without retired reach/outcome promises')
