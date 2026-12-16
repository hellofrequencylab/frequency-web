#!/usr/bin/env node
// LIVE-4006: a Collaborator opens To-dos, sees only the projects they are on, adds to them and moves only
// their own to-dos (Projects redesign build brief 2026-12-15, step 6). Exits 1 while the gap stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const f = []
const todos = 'app/(main)/spaces/[slug]/settings/todos'

const seat = code('lib/spaces/work-seat.ts')
if (!/export function workSeat[(<]/.test(seat) || !/export function mayChangeTodo[(<]/.test(seat)) f.push('nothing says who is a Collaborator or which to-dos they may move')

const page = code(`${todos}/page.tsx`)
if (!/workSeat\(caps\)/.test(page)) f.push('the To-dos page still turns a Collaborator away')
if (!/collaborator \? Boolean\(t\.planId\) && planTitle\.has\(/.test(page)) f.push('a Collaborator is not held to the to-dos of the projects they can read')

const actions = code(`${todos}/actions.ts`)
const add = actions.slice(actions.indexOf('export async function quickAddTodo('), actions.indexOf('export async function setTodoStatus('))
const move = actions.slice(actions.indexOf('export async function setTodoStatus('), actions.indexOf('export async function setTodoLabels('))
const label = actions.slice(actions.indexOf('export async function setTodoLabels('))
if (!/resolveWorker\(slug\)/.test(add) || !/collaborator && !planId/.test(add)) f.push('a Collaborator cannot add a to-do, or can add one outside a project')
if (!/resolveWorker\(slug\)/.test(move) || !/mayChangeTodo\(editor\.seat, editor\.profileId, theirs\.assigneeProfileId\)/.test(move)) f.push('a Collaborator cannot move their own to-do, or can move someone else\'s')
if (!/resolveEditor\(slug\)/.test(label)) f.push('labels are no longer held to the team')

const shell = code('components/frequency/admin/space-console.tsx')
if (!/collaboratorNavItems\(space\.slug\)/.test(shell)) f.push('a Collaborator gets no console menu, or the team\'s whole menu')

// A project's owner changes from its own page (owner 2026-12-16).
if (!/data-project-owner/.test(code('app/(main)/spaces/[slug]/settings/plans/[planId]/project-page.tsx')) || !/<PlanOwnerField/.test(code('app/(main)/spaces/[slug]/settings/plans/[planId]/project-page.tsx'))) f.push('the project page has no owner picker')

if (f.length) {
  console.error(`LIVE-4006 FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4006 ok')
