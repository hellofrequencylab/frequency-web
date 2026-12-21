#!/usr/bin/env node
// Help Gaps "To write" list after private help logging (SCAN-1647). Question: since LIVE-4551
// stores every private help search as the bare label "Help answer missing", does the admin
// list still rank what to write, or collapse into one meaningless row? Exit 1 while it collapses.
import { readFileSync } from 'node:fs'

const tab = readFileSync(new URL('../../components/admin/vera-ai/help-gaps-tab.tsx', import.meta.url), 'utf8')
const usage = readFileSync(new URL('../../lib/ai/usage.ts', import.meta.url), 'utf8')
const f = []
if (!/'Help answer missing'/.test(usage)) f.push('usage.ts no longer redacts private searches; re-check this probe')
if (!/top_slug/.test(tab) || !/top_category/.test(tab)) f.push('help-gaps-tab.tsx does not read the closest guide, so redacted rows all group as one')
if (!/'Help answer missing'/.test(tab)) f.push('help-gaps-tab.tsx does not recognise the redacted label')
if (f.length) {
  console.log('FAIL SCAN-1647\n- ' + f.join('\n- '))
  process.exit(1)
}
console.log('PASS SCAN-1647: redacted help searches are grouped by their closest guide')
