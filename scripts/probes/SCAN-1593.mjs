#!/usr/bin/env node
// SCAN-1593: the Program Library never leaves an orphan to-do Plan (a second click, or failed tasks, drop
// the new Plan) and never shows "Kit 0 of N" / "No Chapters yet" over a failed read.
import { readFileSync } from 'node:fs'
const s = readFileSync('lib/programs/library-data.ts', 'utf8')
const bad = []
if (!/from\('space_plans'\)\.delete\(\)\.eq\('id', planId\)/.test(s)) bad.push('startProgramPlan never deletes a Plan it could not link')
if (!/\.is\('space_plan_id', null\)\s*\n\s*\.select\('id'\)/.test(s)) bad.push('the link update does not report whether it matched')
if ((s.match(/if \(kitRes\.error\) throw/g) || []).length < 2) bad.push('a kit read error renders as an empty kit')
if ((s.match(/if \(chaptersRes\.error\) throw/g) || []).length < 2) bad.push('a Chapters read error renders as no Chapters')
if (bad.length) { console.error('SCAN-1593: ' + bad.join('; ')); process.exit(1) }
console.log('SCAN-1593: ok')
