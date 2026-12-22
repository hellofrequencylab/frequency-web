#!/usr/bin/env node
// LIVE-1277 after SCAN-1541: the join funnel's first screen keeps its fixes, and the card-light
// query matches the kit's own fq-block class, so it never boxes a Tailwind `block` element.
// (The original probe required site-fx.tsx to select div.block; SCAN-1541 narrowed it to div.fq-block.)
import { existsSync, readFileSync } from 'node:fs'

const r = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const k = r('app/themes/frequency/kit-site.css')
const fx = r('components/frequency/site/shell/site-fx.tsx')
const i = r('app/join/(induction)/induction.tsx')
const w = r('components/frequency/site/pages/funnel/induction-welcome.tsx')
const bad = []
if (/\] \.block\{/.test(k) || !fx.includes('div.fq-block') || /['",]\s*\.?block\s*[,'"]/.test(fx))
  bad.push('the kit .block card rule or the card-light query still hits Tailwind block (the double-card glitch)')
if (!w.includes('iw-card') || !i.includes('InductionWelcome')) bad.push('the first beat is not the compact kit screen')
if (i.includes('fixed inset-x-0 top-3 z-50') && !i.includes('preview && !fq')) bad.push('the Preview badge still overlaps the header')
if (bad.length) {
  console.error('LIVE-1277: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-1277: the join funnel first screen holds, and the card light targets div.fq-block only')
