#!/usr/bin/env node
// LIVE-4045: the Projects page neither reads nor sends a Space's deals until the address asks for them
// (owner 2026-12-16: "The projects pages are loading super slow"). Exits 1 while every visit carries them.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const f = []
const pure = code('lib/calendar/plans-place.ts')
if (!/export function needsDeals[(<]/.test(pure)) f.push('nothing says which addresses need the deals')
const page = code('app/(main)/spaces/[slug]/settings/plans/page.tsx')
if (!/const withDeals = needsDeals\(/.test(page)) f.push('the Projects page does not ask whether the address needs the deals')
if (!/if \(!withDeals\) return[\s\S]{0,120}rows: null/.test(page)) f.push('the CRM rows are read on every visit')
if (!/withDeals \? everyPlan : everyPlan\.filter\(\(p\) => p\.targetKind !== 'client'\)/.test(page)) f.push('the deal projects are sent on every visit')
const place = code('app/(main)/spaces/[slug]/settings/plans/plans-place.tsx')
if (!/dealsHeld \? \(href: string\) => startFetch\(\(\) => router\.replace\(href/.test(place)) f.push('the Deals chip never asks the server for the held deals')
if (!/if \(missingDeals\) router\.refresh\(\)/.test(place)) f.push('an address that needs held deals is left without them')

if (f.length) {
  console.error('LIVE-4045 FAIL\n' + f.map((x) => ' - ' + x).join('\n'))
  process.exit(1)
}
console.log('LIVE-4045 ok')
