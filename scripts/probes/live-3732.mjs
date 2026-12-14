// LIVE-3732: a teammate's resume is filed privately on their Team record, and a teammate with no account yet
// can carry a photo.
// Consequence measured, from the tree:
//   1. the resume is stored in the private library-private bucket and only ever shown as a short signed link;
//   2. the admin profile shows the resume link and has the upload forms; the teammate view never shows it;
//   3. a pending teammate's card reads their photo, and it becomes their profile photo on signup when they have none.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const team = read('lib/team/team.ts')
if (!/TEAM_FILES_BUCKET = 'library-private'/.test(team) || !/createSignedUrl\(path, RESUME_TTL_SECONDS\)/.test(team)) fail.push('resume is not private and signed')
if (!/export async function saveTeamResume/.test(team) || !/export async function saveTeamPhoto/.test(team)) fail.push('no way to file a resume or photo')
if (!/avatarUrl: str\(team\.avatar_url\)/.test(team)) fail.push('pending card ignores its photo')
if (!/\.is\('avatar_url', null\)/.test(team)) fail.push('photo is not carried onto a new account')
const page = read('app/(main)/admin/team/person/[id]/page.tsx')
if (!/details\.resume/.test(page) || !/uploadTeamFileAction/.test(page)) fail.push('admin profile lacks resume link or upload')
if (existsSync('app/(main)/team/people/[id]/page.tsx') && /resume/i.test(read('app/(main)/team/people/[id]/page.tsx'))) fail.push('teammate view shows the resume')
if (!/requireAdmin\('admin'\)[\s\S]*uploadTeamFileAction|uploadTeamFileAction[\s\S]*requireAdmin\('admin'\)/.test(read('app/(main)/admin/team/actions.ts'))) fail.push('upload is not admin only')
if (fail.length) {
  console.error(`LIVE-3732: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: resume filed privately, pending photo carried')
