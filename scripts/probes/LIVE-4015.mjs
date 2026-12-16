#!/usr/bin/env node
// LIVE-4015: a project's page opens on one header (owner with photo, people, numbers), and a closed to-do
// shows a few link pills and counts the rest (owner 2026-12-16). Exits 1 while the gap stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const f = []
const stats = code('lib/calendar/project-stats.ts')
if (!/export function projectTodoStats[(<]/.test(stats)) f.push('nothing counts a project\'s to-dos for its header')

const page = code('app/(main)/spaces/[slug]/settings/plans/[planId]/project-page.tsx')
const head = page.slice(page.indexOf('data-project-header'), page.indexOf('</header>'))
if (!head) f.push('the project page has no header')
if (!/data-project-owner[\s\S]{0,200}<Avatar /.test(head)) f.push('the header does not show the owner\'s photo')
if (!/<PlanOwnerField/.test(head)) f.push('the owner no longer changes from the header')
if (!/data-project-people/.test(head)) f.push('the header does not show the people on the project')
if ((head.match(/<StatCard /g) ?? []).length < 4 || !/projectTodoStats\(todos, today\)/.test(page)) f.push('the header does not show the project in numbers')
if (!/avatarUrl: m\.avatarUrl/.test(code('app/(main)/spaces/[slug]/settings/plans/[planId]/page.tsx'))) f.push('the page is not given the team\'s photos')

const pills = code('app/(main)/spaces/[slug]/settings/calendar/plan-todo-links.tsx')
if (!/data-plan-todo-pills-more/.test(pills) || !/links\.slice\(0, limit\)/.test(pills)) f.push('a closed to-do still draws every one of its links')

if (f.length) {
  console.error(`LIVE-4015 FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4015 ok')
