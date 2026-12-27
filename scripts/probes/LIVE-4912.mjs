// LIVE-4912: the Travel Trips page filters its trips by month and by place, with no script. The trip lists (timeline, cards,
// agenda, list) wrap their trips in TripFilter; each trip carries its month, place and pair keys; the chips are radio inputs
// and an inline sheet scoped to the list hides what they rule out, with an empty note for a pair no trip shares.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const fail = []
const parts = code(read('components/page-editor/blocks/travel-parts.tsx'))
const blocks = code(read('components/page-editor/blocks/travel.tsx'))

if (!/export function tripFacets\(/.test(parts)) fail.push('travel-parts.tsx has no tripFacets (the month and place values a list offers)')
if (!/T\.length < 3\) return null/.test(parts)) fail.push('the filter is not held back under three trips')
if (!/months\.size > 1/.test(parts) || !/places\.size > 1/.test(parts)) fail.push('a facet with one value is still offered')
if (!/data-fk=\{tripKeys\(t\)\}/.test(parts)) fail.push('a filtered trip does not carry its keys')
if (!/type="radio"/.test(parts) || !/:has\(#\$\{id\}-m-/.test(parts)) fail.push('the chips are not radio inputs read by a scoped :has() sheet')
if (!/input:focus-visible\+label\{outline:2px solid var\(--tv-focus-ring\)/.test(parts)) fail.push('a focused chip shows no ring in the theme token')
if (!/\.tv-fempty\{display:block\}/.test(parts)) fail.push('a month and place no trip shares shows no empty note')
if (/<script|useEffect|useState|'use client'/.test(parts.slice(parts.indexOf('Trip filters')))) fail.push('the filter reaches for script')
if ((blocks.match(/<TripFilter T=\{filterable\}>/g) ?? []).length < 2) fail.push('the timeline and the other trip lists are not wrapped in TripFilter')
if (!/const filterable = p\.afterFeatured === true \? \[\] : T/.test(blocks)) fail.push('the short list under the featured trip offers a filter')
if (!/data-fk=\{groupKeys\(list\)\}/.test(blocks)) fail.push('a timeline season does not carry its trips keys, so an empty season would stay')

if (fail.length) {
  console.error(`LIVE-4912 FAIL:\n - ${fail.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4912 ok: the Travel Trips page filters by month and place, no script')
