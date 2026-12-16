#!/usr/bin/env node
// LIVE-4001: Private projects have a switch, an Admin is told why they see one, a link to one a teammate
// cannot read says so and who to ask, and an invite offers Admin, Editor and Collaborator
// (Projects redesign build brief 2026-12-15, step 6). Exits 1 while the gap stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const f = []
const settings = 'app/(main)/spaces/[slug]/settings'

const privacy = code('lib/calendar/project-privacy.ts')
if (!/export function maySetProjectVisibility[(<]/.test(privacy)) f.push('nothing decides who may make a project Private')
if (!/export function seesPrivateAsAdmin[(<]/.test(privacy)) f.push('nothing decides when an Admin is told they see a Private project as an Admin')

if (!/visibility: projectVisibility\(r\.visibility\)/.test(code('lib/calendar/plans.ts'))) f.push('a project read from the database does not carry whether it is Private')

const actions = code(`${settings}/calendar/project-deal-actions.ts`)
const setter = actions.slice(actions.indexOf('export async function setProjectVisibility('))
if (!actions.includes('export async function setProjectVisibility(')) f.push('there is no action that makes a project Private')
else if (!/maySetProjectVisibility\(/.test(setter)) f.push('making a project Private does not check the caller is its owner or an Admin on the server')

const page = code(`${settings}/plans/[planId]/page.tsx`)
if (!/privatePlanOwner\(/.test(page) || !/privateProjectNotice\(/.test(page)) f.push('a link to a Private project still reads "not found" instead of saying it is private and who to ask')
if (!/seesPrivateAsAdmin\(/.test(page)) f.push('the project page never works out that an Admin reads a Private project they are not on')

const client = code(`${settings}/plans/[planId]/project-page.tsx`)
if (!/You see this as an Admin/.test(client)) f.push('a Private project does not tell an Admin they see it as an Admin')
if (!/canSetPrivacy \? <ProjectPrivacy /.test(client)) f.push('the Private switch is not in Project settings, or is drawn for people who cannot use it')

const invite = code('components/spaces/invite-form.tsx')
const options = invite.slice(invite.indexOf('const ROLE_OPTIONS'), invite.indexOf('const ROLE_LABEL'))
if (!/value: 'viewer', label: 'Collaborator'/.test(options)) f.push('an invite does not offer Collaborator')
if (/moderator/.test(options)) f.push('an invite still offers a fourth role')
if (!/useState<SpaceRole>\('editor'\)/.test(invite)) f.push('the invite picker does not start at Editor')

// Links on a to-do read as links and show on the closed row (owner 2026-12-16).
const pills = code(`${settings}/calendar/plan-todo-links.tsx`)
if (!/<Link2 /.test(pills) || !/text-primary-strong/.test(pills)) f.push('a to-do link pill does not read as a link (no link mark or link colour)')
for (const host of [`${settings}/plans/[planId]/project-page.tsx`, `${settings}/todos/todos-place.tsx`, `${settings}/calendar/plan-drawer.tsx`]) {
  if (!/<TodoLinkPills notes=\{t\.notes\} collapsed \/>/.test(code(host))) f.push(`${host} does not show a to-do's links while it is closed`)
}

if (f.length) {
  console.error(`LIVE-4001 FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log('LIVE-4001 ok')
