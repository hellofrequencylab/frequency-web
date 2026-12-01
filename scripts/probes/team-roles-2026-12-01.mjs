#!/usr/bin/env node
// Team that means something (Phase 5 of the Projects, Calendar and Team plan; owner 2026-12-01: new
// teammates join as Editor and whoever invites them can raise the role; nobody is demoted).
// Exits 1 while the gap stands. Usage: node scripts/probes/team-roles-2026-12-01.mjs SCAN-1418
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const code = (p) =>
  (existsSync(new URL(p, root)) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PROBES = {
  // Accepting an invite never lowers the role of someone already on the team, and the picker says what each role does.
  'SCAN-1418': () => {
    const f = []
    const inv = code('lib/spaces/invites.ts')
    if (!/role:\s*acceptedInviteRole\(existingMembership,\s*invite\.role\)/.test(inv)) f.push('accepting an invite still seats the person at the invite role, so an Admin re-invited as Editor is demoted')
    if (!/return isSpaceRole\(raw\) \? raw : 'editor'/.test(inv)) f.push('an invite with no role no longer defaults to Editor')
    if (!/useState<SpaceRole>\('editor'\)/.test(code('components/spaces/invite-form.tsx'))) f.push('the invite picker does not start at Editor')
    if (!/<RoleHint role=\{role\}/.test(code('components/spaces/invite-form.tsx'))) f.push('the invite picker does not say what the picked role can do')
    return f
  },
  // Today (Everyone) and Projects show each teammate's open to-dos and planned hours this week, with a flag past a week.
  'SCAN-1419': () => {
    const f = []
    if (!/export function buildWorkload\(/.test(code('lib/work/workload-core.ts'))) f.push('there is no workload model')
    if (!/WEEK_CAPACITY_MINUTES/.test(code('components/work/workload-strip.tsx'))) f.push('the workload strip does not flag anyone past a week')
    if (!/<WorkloadStrip /.test(code('app/(main)/spaces/[slug]/settings/today/page.tsx'))) f.push('Today does not show the team workload')
    if (!/<WorkloadStrip /.test(code('app/(main)/spaces/[slug]/settings/plans/page.tsx'))) f.push('Projects does not show the team workload')
    return f
  },
}

const id = process.argv[2]
if (!id || !PROBES[id]) {
  console.error(`usage: node scripts/probes/team-roles-2026-12-01.mjs <${Object.keys(PROBES).join('|')}>`)
  process.exit(2)
}
const f = PROBES[id]()
if (f.length) {
  console.error(`${id} FAIL\n - ${f.join('\n - ')}`)
  process.exit(1)
}
console.log(`${id} ok`)
