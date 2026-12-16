#!/usr/bin/env node
// LIVE-4010: a Collaborator opens the page of a project they are on, works its to-dos, and is shown
// nothing that runs the project (Projects redesign build brief 2026-12-15, step 6). Exits 1 while the gap stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const f = []
const dir = 'app/(main)/spaces/[slug]/settings/plans/[planId]'
const page = code(`${dir}/page.tsx`)
if (!/workSeat\(caps\) === 'collaborator'/.test(page)) f.push('the project page still turns a Collaborator away')
if (!/await getSpacePlan[(<]space\.id, planId\)/.test(page)) f.push('the project is not read on the caller\'s own session')
if (!/collaboratorId=\{collaborator \? viewerProfileId : null\}/.test(page)) f.push('the page is not told the viewer is a Collaborator')

const client = code(`${dir}/project-page.tsx`)
if (!/\{collaborator \? null : \(\s*<Button[\s\S]{0,160}data-project-settings/.test(client)) f.push('a Collaborator is still offered Project settings')
if (!/const mine = !collaborator \|\| t\.assigneeProfileId === collaboratorId/.test(client)) f.push('a Collaborator can tick a to-do that is not theirs')

if (!/plans\/\$\{t\.planId\}\?todo=/.test(code('app/(main)/spaces/[slug]/settings/todos/todos-place.tsx'))) f.push('To-dos does not link a to-do to its project page')

if (f.length) {
  console.error(`LIVE-4010 FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4010 ok')
