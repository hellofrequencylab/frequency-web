#!/usr/bin/env node
// LIVE-4022: To-dos has a Team load view: a column a person, due in seven days, hours, a flag past forty
// (Projects redesign build brief 2026-12-15, step 7). Exits 1 while the gap stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const f = []
const model = code('lib/work-views/team-load.ts')
if (!/export function teamLoadColumns[(<]/.test(model)) f.push('nothing builds the team load columns')
if (!/buildWorkload\(/.test(model)) f.push('team load counts on its own, apart from the one workload model')

const board = code('app/(main)/spaces/[slug]/settings/todos/team-load.tsx')
if (!/data-team-load-column/.test(board)) f.push('no column is drawn for a person')
if (!/c\.over \?[\s\S]{0,160}Over \{TEAM_LOAD_CAPACITY_LABEL\}/.test(board)) f.push('a week past forty hours is not flagged in words')

const place = code('app/(main)/spaces/[slug]/settings/todos/todos-place.tsx')
if (!/const load = !collaborator && params\.get\('view'\) === TEAM_LOAD_VIEW/.test(place)) f.push('To-dos does not open Team load from its address, or opens it for a Collaborator')
if (!/<TeamLoad /.test(place)) f.push('To-dos never draws Team load')
if (!/name: 'Team load', query: \{ view: 'load' \}/.test(code('lib/work-views/todo-view.ts'))) f.push('Team load is not one of the To-dos views')

if (f.length) {
  console.error(`LIVE-4022 FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4022 ok')
