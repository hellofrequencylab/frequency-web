#!/usr/bin/env node
// LIVE-3916: The Business of Community sales page makes one ask in its hero and names each week's document once
// (owner 2026-12-15, "Go with recommended best practice on all decisions", audit
// https://claude.ai/artifact/VhU6e36jK6Tme6r4rYA4pw). The hero offered "Join" and "book a call" side by side, the
// Community Book list named two of the four documents by their meeting instead, and the quote gave Daniel a second title.
import { readFileSync } from 'node:fs'

const kit = readFileSync(new URL('../../components/frequency/site/pages/courses/business-of-community.tsx', import.meta.url), 'utf8')
const bad = []

const hero = kit.slice(kit.indexOf('<section className="boc-hero"'), kit.indexOf('</section>', kit.indexOf('<section className="boc-hero"')))
if (!hero) bad.push('no hero section found')
if (hero.includes('<CallFirst />')) bad.push('the hero still offers the call beside Join')
if ((kit.match(/<CallFirst \/>/g) || []).length !== 1) bad.push('the call door should stay once, in the closer')
for (const page of ['Your sit-down page', 'Your opening page', 'Your run sheet', 'Your money page'])
  if (!kit.includes(`page: '${page}'`)) bad.push(`the Community Book list does not name "${page}"`)
if (kit.includes('Founder and Architect')) bad.push('the quote gives Daniel a second title')

if (bad.length) {
  console.error('LIVE-3916 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3916 PASS: one ask in the hero, one name per document')
