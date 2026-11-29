#!/usr/bin/env node
// Quest Season 2 on the winter solstice (SCAN-1392). Question: when Dec 21 2026 arrives, does
// Season 1 close and Season 2 open with its own Quest and three official Journeys, with no hand
// step, and does a member mid-Journey keep 7 days to finish? Exit 1 (FAIL) while the gap stands.
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const read = (p) => (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const f = []
const seasons = code('lib/seasons.ts')
const promote = seasons.slice(seasons.indexOf('export async function promoteDueScheduledSeasons'))
if (!/rpc\('reset_season'\)/.test(promote)) f.push('the go-live cron never closes the Live season, so Season 1 blocks Season 2 forever')
if (!/from\('quests'\)/.test(promote) || !/status: 'archived'/.test(promote)) f.push('the rollover never swaps the Quest, so the map keeps showing Season 1')
if (!/QUEST_ROLLOVER_GRACE_DAYS\s*=\s*7/.test(seasons) || !/window_ends_at: graceEnd/.test(promote)) f.push('a run in flight on the old Quest gets no 7-day grace')
if (!/promoteDueScheduledSeasons/.test(code('app/api/cron/season-go-live/route.ts'))) f.push('the season-go-live cron does not run the rollover')

const dir = new URL('supabase/migrations/', root)
const sql = readdirSync(dir).filter((n) => n.endsWith('.sql')).map((n) => readFileSync(new URL(n, dir), 'utf8')).join('\n')
if (!/insert into public\.seasons[\s\S]{0,200}\(\s*2,\s*'[^']+'[\s\S]{0,400}'2026-12-21T08:00:00Z'[\s\S]{0,80}'scheduled'/i.test(sql)) f.push('no scheduled Season 2 row going live on the solstice')
if (!/'season-quest-2', 2,/.test(sql)) f.push('Season 2 has no Quest')
for (const slug of ['sit-mind', 'sit-body', 'sit-spirit']) {
  if (!new RegExp(`seed_journey\\(v_quest, '${slug}'`).test(sql)) f.push(`no official Journey ${slug}`)
  if (!new RegExp(`seed_capstone\\(v_\\w+, 'express-${slug}'`).test(sql)) f.push(`no Expression capstone for ${slug}`)
}

if (f.length) {
  console.log('FAIL SCAN-1392\n- ' + f.join('\n- '))
  process.exit(1)
}
console.log('PASS SCAN-1392: Season 2 is scheduled for the solstice and the cron rolls Season 1 over with a 7-day grace.')
