// LIVE-3964 probe: a Space set to list low (preferences.listedLow) never leads a Frequency index. The directory
// and home ranking put it last, the Featured and Founding rows skip it, and the event shelves fill from everyone
// else's gatherings first.
import { readFileSync, existsSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3964: ${m}`); process.exit(1) }
if (!existsSync('lib/spaces/listed-low.ts')) fail('there is no listed-low switch')
const discovery = readFileSync('lib/spaces/discovery.ts', 'utf8')
if (!/sinkListedLow\(spaces, \(s\) => s\.listedLow\)/.test(discovery)) fail('the Spaces directory does not put a low-listed Space last')
const sections = readFileSync('lib/spaces/directory-sections.ts', 'utf8')
if (!/s\.directoryFeatured && !s\.listedLow/.test(sections) || !/all\.filter\(\(s\) => !s\.listedLow\)/.test(sections)) fail('the Featured or Founding row can still pick a low-listed Space')
const shelf = readFileSync('components/frequency/site/pages/shared/data.ts', 'utf8')
if (!/sinkLowListedEvents\(folded\)/.test(shelf)) fail('the home shelf does not fill from other gatherings first')
const hub = readFileSync('app/discover/page.tsx', 'utf8')
if (!/sinkLowListedEvents\(upcoming\)\)\.slice\(0, 4\)/.test(hub)) fail('the /discover shelf does not fill from other gatherings first')
const index = readFileSync('app/(main)/events/index-data.ts', 'utf8')
if (!/const byLow = listedLow\(a\) - listedLow\(b\)/.test(index)) fail('the /events default order does not put a low-listed Space last')
console.log('LIVE-3964: low-listed Spaces never lead a Frequency index')
