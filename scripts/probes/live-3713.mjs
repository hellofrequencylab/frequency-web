// LIVE-3713: a Work match card opens the whole match on its own page.
// Consequence measured, from the tree:
//   1. every pair card on /admin/team links to the pair page;
//   2. the pair page exists, is admin only and noindexed, and reads the full match by system;
//   3. the full match keeps the card's matcher (personalityMatch) and every workTogether note.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
if (!/href=\{teamPairHref\(p\.a, p\.b\)\}/.test(read('app/(main)/admin/team/page.tsx'))) fail.push('pair cards do not link')
const page = read('app/(main)/admin/team/match/[a]/[b]/page.tsx')
if (!/requireAdmin\('admin'\)/.test(page) || !/index: false/.test(page) || !/teamPairDetail\(/.test(page) || !/TeamProfileFace/.test(page)) fail.push('pair page is not the full admin-only match')
const core = read('lib/team/team-core.ts')
if (!/export function teamPairDetail/.test(core) || !/workTogether\(pa, pb\)/.test(core) || !/personalityMatch\(pa, pb\)/.test(core)) fail.push('full match does not reuse the matcher')
if (!/export async function loadTeamPair/.test(read('lib/team/team.ts'))) fail.push('no pair loader')
if (fail.length) {
  console.error(`LIVE-3713: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: Work match cards open the whole match on its own page')
