#!/usr/bin/env node
// LIVE-3948: following a Space is enough to post on its Community wall (owner 2026-12-15), and a viewer who
// still may not post sees a plain note saying what it takes, never a Join door to a Space that sells nothing.
// Found when a follower (Toni) could not post on Aber Stoat Books: the wall defaulted followers out, the Space
// sells no membership, and "See how to join" opened an empty page.
import { readFileSync, existsSync } from 'node:fs'

const read = (p) => (existsSync(new URL(`../../${p}`, import.meta.url)) ? readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8') : '')
const migration = read('supabase/migrations/20270350030000_wall_followers_post_by_default.sql')
const wall = read('lib/spaces/community-wall.ts')
const core = read('lib/spaces/community-wall-core.ts')
const page = read('app/(main)/spaces/[slug]/(profile)/community/page.tsx')
const bad = []

if (!migration.includes('coalesce(w.followers_interact, true)')) bad.push('the database still reads a missing wall row as followers out')
if (!migration.includes('alter column followers_interact set default true')) bad.push('a new wall settings row still defaults followers out')
if (!/followersInteract: true,\s*\}/.test(wall)) bad.push('the page still believes followers may not post by default')
if (!core.includes('export function wallPostNote(')) bad.push('no note says what posting on a wall takes')
if (!page.includes('wallPostNote(') || !page.includes('<FollowSpaceButton')) bad.push('the closed-to-post note offers no Follow button')
if (!page.includes('spaceHasActiveMembershipTiers(')) bad.push('the wall still offers See how to join on a Space that sells no membership')

if (bad.length) {
  console.error('LIVE-3948 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3948 ok')
