// LIVE-4848: one headless browser network (Chrome on Windows, 1280x1200 screen, English, no referrer, /events and
// /sign-in, 94 countries) made 1,593 of 2,488 production GA4 sessions on Dec 10-24 2026, so every traffic number
// read about 3.4 times too high. This probe holds the consequence: the reports every number is built on (the GA4
// report reader, the Insights scoreboard that uses its presets, and Site Watch's day trend) leave the bot screens out.
// Run: node scripts/probes/LIVE-4848.mjs
import fs from 'node:fs'

const bad = []
const reader = fs.readFileSync('lib/analytics/ga-report.ts', 'utf8')
const screens = reader.match(/GA_BOT_SCREENS[^=]*=\s*\[([^\]]*)\]/)?.[1] ?? ''
if (!/'1280x1200'/.test(screens)) bad.push('GA_BOT_SCREENS no longer lists 1280x1200')
if (!/spec\.hosts === 'site' && spec\.bots === 'drop'\) expressions\.push\(gaBotScreenExclusion\(\)\)/.test(reader)) bad.push('site-host reports no longer drop the bot screens by default')
if (!/ask\.bots \?\? shared\.bots \?\? 'drop'/.test(reader)) bad.push("the reader's default is no longer bots: 'drop'")
const watch = fs.readFileSync('lib/site-watch/google.ts', 'utf8')
if (!/name: 'date' \}\], metrics: \[\{ name: 'sessions' \}, \{ name: 'engagedSessions' \}\], limit: 40 \}, \{ humans: true \}\)/.test(watch)) bad.push("Site Watch's day trend counts the bot screens")
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4848: traffic reports count people, not the 1280x1200 bot')
