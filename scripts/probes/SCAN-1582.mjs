#!/usr/bin/env node
// SCAN-1582 (owner 2026-12-09: "We're starting with minimal community groups and almost no authentic
// action. I want to strip it down to the core things and not over promise ... a meaningful tool tip /
// intro explaining circles and a cleverly designed index page. With authentic and best practice sorting").
// Pins the consequence on both Circles lists: what a Circle is is said on the page, a small directory
// is one plain list, no card prints a tiny head count or a Starter's "0 members", and the default order
// reads real meetups and never the member count.
import { readFileSync } from 'node:fs'

const r = (p) => readFileSync(p, 'utf8')
const bad = []
const body = r('components/frequency/members/circles/circles-body.tsx')
const order = r('lib/circles/index-order.ts')
const data = r('lib/circles/index-data.ts')
const pub = r('components/frequency/site/pages/discover/circles.tsx')

if (!/<WhatIsACircle open=/.test(body)) bad.push('/circles does not say what a Circle is')
if (!/listedCount < BROWSE_TOOLS_FLOOR/.test(body)) bad.push('a small directory still draws the big-directory tools')
if (/\$\{c\.member_count\} \$\{/.test(body) || /'Starter'/.test(body)) bad.push('a card prints a raw head count or a Starter badge')
if (!/circleStandingLine\(c\)/.test(body)) bad.push('cards do not use the standing line')
if (!/<StarterIdeas starters=/.test(body)) bad.push('Starter Circles are not an ideas row')
if (/Your <span className="serif">Circles/.test(body)) bad.push('the page is still titled Your Circles')
if (!/SMALL_COUNT_FLOOR = 5/.test(order)) bad.push('the small-count floor moved')
const cmp = order.slice(order.indexOf('export function honestCircleOrder'), order.indexOf('export function hostFirstName'))
if (/member_count|memberCount/.test(cmp)) bad.push('the default order reads the member count')
if (!/nextAt/.test(cmp) || !/lastAt/.test(cmp)) bad.push('the default order does not read meetups')
if (!/honestCircleOrder\(now\)/.test(data) || !/loadCirclePulse\(/.test(data)) bad.push('/circles is not in the honest order')
if (/a\.name\.localeCompare\(b\.name\)\)\n/.test(data)) bad.push('the default sort is alphabetical again')
if (!/honestCircleOrder\(/.test(r('app/discover/circles/page.tsx'))) bad.push('/discover/circles is not in the honest order')
if (/divides to stay close|upcoming events|standing times|'Forming'/.test(pub)) bad.push('/discover/circles over-promises again')
if (!/SMALL_COUNT_FLOOR/.test(pub)) bad.push('/discover/circles prints tiny head counts')
if (bad.length) {
  console.error('SCAN-1582: ' + bad.join('; '))
  process.exit(1)
}
console.log('SCAN-1582: ok')
