#!/usr/bin/env node
// LIVE-3701: members can add an optional, private birth time and city to the astrology signal,
// and the save stores a full birth sky (ADR-2020). Fails if the birth_sky column loses its
// migration, if the save stops computing the sky from date + time + place (with the zone from
// the place), if the form drops either field, or if help and privacy stop saying so.
import { readFileSync, readdirSync } from 'node:fs'

const read = (p) => readFileSync(p, 'utf8')
const fails = []

const mig = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql'))
  .find((f) => /add column if not exists birth_sky jsonb/.test(read(`supabase/migrations/${f}`)))
if (!mig) fails.push('no migration adds member_match_prefs.birth_sky')

const action = read('app/(main)/settings/connections/match-actions.ts')
for (const needle of ['computeBirthSky(', 'localBirthToUtc(', 'tzFromLatLng(', 'patch.birth_sky =', 'birthTime', 'birthPlace']) {
  if (!action.includes(needle)) fails.push(`the match save action no longer uses ${needle}`)
}

const form = read('components/settings/match-prefs-form.tsx')
if (!/id="birthTime"/.test(form)) fails.push('the match form has no birth time field')
if (!/<LocationAutocomplete/.test(form)) fails.push('the match form has no birth city field')

const prefs = read('lib/match/prefs.ts')
if (!/birthSky: parseBirthSky\(r\.birth_sky\)/.test(prefs)) fails.push('lib/match/prefs.ts does not read the stored sky')

const help = read('content/help/connecting/matching-and-romance.md')
if (!/Birth time/.test(help) || !/Human Design/.test(help)) fails.push('the matching help article does not explain birth time and Human Design')
if (!/birth time and city/.test(read('app/privacy/page.tsx'))) fails.push('the privacy policy does not list the birth time and city')

if (fails.length) {
  console.error('LIVE-3701 FAIL\n- ' + fails.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3701 ok')
