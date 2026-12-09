#!/usr/bin/env node
// EMAIL-119 (owner 2026-12-09): founder outreach never goes to a bar, brewery, winery or anything with alcohol
// energy, and cold outreach goes to places that regulate or boost the nervous system, which includes community
// gathering places (bookstores, theaters, museums, event spaces), never to a church, synagogue or mosque (spiritual centers are welcome). The enroll queue leaves the rest out and the
// drip runner stops an alcohol place however it got in. Fails on the tree before: no lib/crm/outreach-fit.ts.
import { readFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : (bad.push(`missing ${f}`), ''))
const need = (cond, msg) => { if (!cond) bad.push(msg) }

const fitFile = 'lib/crm/outreach-fit.ts'
if (existsSync(fitFile)) {
  const { isAlcoholVenue, fitsNervousSystemFocus, isReligiousInstitution } = await import(pathToFileURL(fitFile).href)
  for (const s of ['Dogleg Brewing Co.', 'kenna@duckfootbeer.com', 'Saddle Bar', 'teri@ramonaranchwines.com', 'Twisted Horn Mead & Cider', 'info@pourhouseoceanside.com', 'Carruth Cellars'])
    need(isAlcoholVenue([s]), `not caught as alcohol: ${s}`)
  for (const s of ['RISE Spiritual Center (Mark Brewer)', 'Peace Love and Yoga', 'Barley Farm Retreat'])
    need(!isAlcoholVenue([s]), `wrongly caught as alcohol: ${s}`)
  for (const s of ['Carlsbad Village Yoga', 'Sacred Sound of the Soul', 'Aber Stoat Books', 'The Grand Ritz Theater', 'Oceanside Museum of Art', 'Agua Hedionda Lagoon Foundation'])
    need(fitsNervousSystemFocus([s]), `not a focus fit: ${s}`)
  need(!fitsNervousSystemFocus(['Coastal Homes Team', 'Realtor in Carlsbad.']), 'a realtor reads as a focus fit')
  for (const s of ['North Coast Church', 'Chabad of Carlsbad', 'Islamic Center of North County', 'Saints in Training', 'Sri Venkateswara Hindu Temple', 'ISKCON San Diego'])
    need(isReligiousInstitution([s]), `not caught as an Abrahamic institution: ${s}`)
  for (const s of ['Seaside Center for Spiritual Living', 'Escondido Center of Self-Realization Fellowship', 'RISE Spiritual Center', 'Bhakti Yoga Shala', 'Cinderella de Groot'])
    need(!isReligiousInstitution([s]) && fitsNervousSystemFocus([s]) || s === 'Cinderella de Groot' && !isReligiousInstitution([s]), `a spiritual place is screened out: ${s}`)
} else bad.push(`missing ${fitFile}`)

const core = read('lib/crm/deal-enroll-core.ts')
need(/'alcohol'/.test(core) && /'religious'/.test(core) && /'off_focus'/.test(core) && /isAlcoholVenue\(known\)/.test(core), 'the enroll screen does not leave out alcohol and off-focus Deals')
need(/key !== 'met'/.test(core), 'a person Daniel met would be screened for focus')
const runner = read('lib/spaces/drip-runner.ts')
need(/reason: 'alcohol_venue'/.test(runner) && /reason: 'religious_institution'/.test(runner), 'the runner does not stop an alcohol seller or religious institution in the founder lane')

if (bad.length) {
  console.error(`EMAIL-119: ${bad.length} problem(s)\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('EMAIL-119: ok')
