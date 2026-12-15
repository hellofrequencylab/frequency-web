#!/usr/bin/env node
// SCAN-1625: the /pricing plans label no longer calls Member a paid plan.
import { readFileSync } from 'node:fs'

const page = readFileSync('components/frequency/site/pages/pricing/frequency-pricing.tsx', 'utf8')
const bad = []
if (/<b>Every paid plan<\/b>has every tool\s*<\/div>\s*<h2 className="h-l">Member, Business or Collective\./.test(page)) bad.push('the plans label still says every paid plan over a heading that starts with Member')
if (!/<b>Three doors<\/b>members always free/.test(page)) bad.push('the plans label does not say Member is free')
if (bad.length) {
  console.error(`SCAN-1625: ${bad.length} gap(s):\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('SCAN-1625: the /pricing plans label says Member is free.')
