#!/usr/bin/env node
// LIVE-3674 (owner ruling 2026-12-12, pricing card 4): niche packages are free setup presets, never priced. Every niche
// door's pricing table opens with a free "Setup for <who>" row, and /pricing answers "Is there a package for my kind
// of work?" with: no separate package or price, the setup is free, the plans are the same for everyone.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const bad = []

const door = read('components/frequency/site/pages/funnel/niche/niche-door.tsx')
if (!/<b>\{`Setup for \$\{setupWho\(config\)\}`\}<\/b>/.test(door)) bad.push('the niche door pricing table has no setup row')
if (!/<span className="pv">Free<\/span>/.test(door)) bad.push('the niche door setup row is not marked Free')
if (!/function setupWho\(config: FunnelConfig\)/.test(door)) bad.push('the setup row does not name who the door is for')

const faq = read('app/(marketing)/pricing/pricing-faq.ts')
if (!/q: 'Is there a package for my kind of work\?'/.test(faq)) bad.push('the pricing FAQ does not answer the package question')
if (!/a: 'Not a separate package or price\..*switches on the tools that work uses, free\..*the plans and prices are the same for everyone\.'/.test(faq)) bad.push('the pricing FAQ package answer does not say the setup is free and the plans are the same')

if (bad.length) {
  console.error(`LIVE-3674 failing:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-3674 ok: niche doors show a free setup row; /pricing says there is no separate package or price.')
