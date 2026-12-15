#!/usr/bin/env node
// LIVE-3975: the Frequency Space (hq) and the admin console are one entity seen from two angles (owner
// 2026-12-15, card "One console, linked"). Consequence measured, from the tree:
//   1. A face work page (Projects, To-dos, Today) resolves to the back office's own page, the face Calendar
//      and every other Space's pages do not (the pure resolver, run here).
//   2. The Space console frames hq for staff in the admin console and redirects its work pages.
//   3. The admin rail draws the Frequency Space as one place after Team, from the admin layout too.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const read = (p) => readFileSync(p, 'utf8')
const fails = []

let face
try {
  face = await import(pathToFileURL('lib/spaces/frequency-face.ts').href)
} catch (e) {
  fails.push(`lib/spaces/frequency-face.ts did not load: ${e.message}`)
}
if (face) {
  const r = face.frequencyWorkRedirect
  if (r('/spaces/hq/settings/plans', '?plan=x', 'frequency') !== '/spaces/frequency/settings/plans?plan=x') fails.push('hq Projects does not open the back office Projects')
  if (r('/spaces/hq/settings/todos', '', 'frequency') !== '/spaces/frequency/settings/todos') fails.push('hq To-dos does not open the back office To-dos')
  if (r('/spaces/hq/settings/today', '', 'frequency') !== '/admin/today') fails.push('hq Today does not open admin Today')
  if (r('/spaces/hq/settings/calendar', '', 'frequency') !== null) fails.push('hq Calendar (its bookings and Google connection) is redirected away')
  if (r('/spaces/royal-temple/settings/plans', '', 'frequency') !== null) fails.push('another Space is redirected')
}

const space = read('components/frequency/admin/space-console.tsx')
if (!/isFrequencyFace\(space\.slug\) && isStaff\(caller\.webRole\)/.test(space)) fails.push('the Space console does not frame hq for staff')
if (!/frequencyWorkRedirect\(/.test(space) || !/<FrequencyAdminConsole[\s\S]*?face=\{/.test(space)) fails.push('the Space console does not redirect hq work pages or pass the face rows')

const admin = read('components/frequency/admin/admin-console.tsx')
if (!/export function frequencySpacePlace/.test(admin) || !/\.\.\.platformPlaces\(rootSlug\), \.\.\.\(face \? \[frequencySpacePlace\(face\)\]/.test(admin)) fails.push('the admin rail has no Frequency Space place after the platform places')
if (!/face=\{isStaff\(webRole\)/.test(read('app/(main)/admin/layout.tsx'))) fails.push('the admin layout does not give staff the Frequency Space place')

if (fails.length) {
  console.error(`LIVE-3975 FAIL\n - ${fails.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-3975 ok: hq is the admin console seen from outside, with one Projects list and one to-do pool')
