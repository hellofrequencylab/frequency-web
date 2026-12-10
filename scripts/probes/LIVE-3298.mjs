#!/usr/bin/env node
// LIVE-3298 (owner 2026-12-09: "adequate descriptions and inspiring CTAs for creation"). Pins the
// consequence on the public Circle page: a stranger reads how joining works, sees the next meetup
// when one exists, gets a join button that names the action, and is invited to start their own.
import { readFileSync } from 'node:fs'

const r = (p) => readFileSync(p, 'utf8')
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\/.*$/gm, '')
const bad = []
const pub = code(r('components/frequency/site/pages/discover/circles.tsx'))
const one = pub.slice(pub.indexOf('export function FrequencyCircle('))
if (!one.includes('How joining works')) bad.push('the public Circle page does not say how joining works')
if (!one.includes('Join this Circle')) bad.push('the join button does not name the action')
if (!/\{next && /.test(one)) bad.push('the public Circle page cannot show its next meetup')
if (!one.includes('Rather start your own?') || !one.includes("href: '/circles/new'")) bad.push('the public Circle page does not invite a visitor to start a Circle')
if (!/next=\{next\}/.test(r('app/discover/circles/[id]/page.tsx'))) bad.push('the page does not pass the next meetup')
if (bad.length) {
  console.error('LIVE-3298: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3298: ok')
