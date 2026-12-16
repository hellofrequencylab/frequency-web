#!/usr/bin/env node
// LIVE-4026: My work across Spaces on To-dos, grouped by Space or due week, and held to what the caller
// may read (Projects redesign build brief 2026-12-15, step 7). Exits 1 while the gap stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const f = []
const read = code('lib/work/my-work.ts')
if (!/export async function loadMyWork[(<]/.test(read)) f.push('nothing reads a person\'s to-dos across Spaces')
if (!/listSeatedSpaces\(viewerId\)/.test(read)) f.push('the read is not held to the Spaces the caller has a seat in')
if (!/t\.planId \? !titles\.has\(t\.planId\) : !space\.team/.test(read)) f.push('a to-do on a project the caller cannot read, or a loose one on a Collaborator seat, can show')
if (!/\.eq\('assignee_profile_id', profileId\)/.test(code('lib/crm/tasks.ts'))) f.push('the to-dos are not held to the caller\'s own')

const pure = code('lib/work-views/my-work.ts')
if (!/export function groupMyWork[(<]/.test(pure) || !/'space' \| 'week'/.test(pure)) f.push('My work cannot group by Space or by due week')

const page = code('app/(main)/spaces/[slug]/settings/todos/page.tsx')
if (!/query\.view === MY_WORK_VIEW \? await loadMyWork\(viewerProfileId\)/.test(page)) f.push('the To-dos page never reads My work, or reads it for someone other than the caller')
const place = code('app/(main)/spaces/[slug]/settings/todos/todos-place.tsx')
if (!/<MyWork\s/.test(place)) f.push('To-dos never draws My work')
if (!/query: \{ view: 'mywork' \}/.test(code('lib/work-views/todo-view.ts'))) f.push('My work is not one of the To-dos views')

if (f.length) {
  console.error(`LIVE-4026 FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4026 ok')
