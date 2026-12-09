#!/usr/bin/env node
// SCAN-1591: a Space follow notice reaches the owner's bell. notifications.reference_id is a uuid column;
// the follow path handed the Space slug, so every notice dead-lettered (12-04 danieltyack, 12-09
// consciouscopperarmory). The follow path now passes the id and the inapp handler drops a non-uuid.
import { readFileSync } from 'node:fs'
const follows = readFileSync('lib/spaces/follows.ts', 'utf8')
const inapp = readFileSync('lib/notifications/inapp.ts', 'utf8')
const bad = []
if (/reference:\s*space\.slug/.test(follows)) bad.push('followSpace still passes the slug as the notice reference')
if (!/reference:\s*space\.id/.test(follows)) bad.push('followSpace does not pass the Space id')
if (!/reference_id:\s*uuidOrNull\(/.test(inapp)) bad.push('the inapp handler writes a raw referenceId into a uuid column')
if (bad.length) { console.error('SCAN-1591: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1591: ok')
