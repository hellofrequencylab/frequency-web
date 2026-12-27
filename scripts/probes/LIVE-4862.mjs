#!/usr/bin/env node
// LIVE-4862 (Daniel 2026-12-27: "be sure every surface represents the changes ... pay special attention to
// /build/system-map"). Pins the consequence: the Build library's system map and app notes describe the rebuilt
// model. A Chapter is automatic (no "formal Chapter" to link), the home Circle is not a Chapter, a Circle page says
// what it runs, the six house Programs carry the names in lib/programs/house-programs.ts (Celestial Table, not
// "The Celestial Table"), and Network member Spaces are Locations. Exit 1 while any of that is stale.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const graph = JSON.parse(read('components/frequency/site/pages/system-map/graph.json')).nodes
const catalog = read('components/frequency/site/pages/system-map/map-catalog.ts')
const notes = read('app/(marketing)/build/apps/app-notes.ts')
const audit = read('components/frequency/site/pages/app-studio/app-audit.ts')
const spacesAudit = read('app/(marketing)/build/apps/spaces-audit/audit-data.json')
const house = read('lib/programs/house-programs.ts')

const bad = []
const text = JSON.stringify(graph)
if (/formal Chapter|linked separately|Chapter process/i.test(text)) bad.push('system map still says a Chapter is linked by hand')
if (/The Celestial Table/.test(text)) bad.push('system map still says "The Celestial Table"')
if (/Network chapters|chapters of one organization|groups or chapters/i.test(text)) bad.push('system map still calls Network member Spaces chapters')
if (!graph.circle4 || !graph.circle.children.includes('circle4') || !/Program it runs/.test(graph.circle4.desc)) bad.push('system map has no "What it does" node on a Circle')
if (!/Chapter badge/.test(graph.chapterConnect?.name ?? '')) bad.push('system map still has "Link a Chapter"')
const names = [...house.matchAll(/name: '([^']+)', channelSlug/g)].map((m) => m[1])
const houseNodes = graph.house.children.map((id) => graph[id].name)
for (const n of names) if (!houseNodes.includes(n)) bad.push(`system map house Programs miss "${n}"`)
for (const id of graph.house.children) {
  if (!/Chapter automatically/.test(graph[`${id}Start`]?.desc ?? '')) bad.push(`${id}Start does not say the Chapter is automatic`)
  if (!/apart from the Chapters/.test(graph[`${id}Home`]?.desc ?? '')) bad.push(`${id}Home does not say the home Circle is not a Chapter`)
}
if (/managed chapters/i.test(catalog)) bad.push('map catalog still says managed chapters')
if (/Connect chapters and enrollment|Network suite · Chapters|boundaries between two chapters/.test(notes)) bad.push('app notes still describe retired Chapter screens')
if (/chapters and enrollment|local chapters|Manage chapters/.test(audit)) bad.push('app audit still says chapters for Network')
if (/"Partners \+ Chapters"|"Open from Chapters"|Restrict chapter controls/.test(spacesAudit)) bad.push('Spaces audit still says Chapters for Locations')

if (bad.length) {
  console.log('FAIL LIVE-4862: ' + bad.join('; '))
  process.exit(1)
}
console.log('PASS LIVE-4862: the system map and app notes describe automatic Chapters, home Circles, Celestial Table and Locations')
