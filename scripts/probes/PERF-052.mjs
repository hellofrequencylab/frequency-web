// PERF-052 probe: To-dos and a project's page wait on nothing they do not need. Before, each page read the
// caller after the address, the capabilities after the access, To-dos read My work after the Space's own
// rows, and a Collaborator's project page read its to-dos after the rest: four reads in a row that need
// nothing from each other.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`PERF-052: ${m}`); process.exit(1) }
const todos = readFileSync('app/(main)/spaces/[slug]/settings/todos/page.tsx', 'utf8')
const project = readFileSync('app/(main)/spaces/[slug]/settings/plans/[planId]/page.tsx', 'utf8')
const together = /Promise\.all\(\[\s*resolveSpaceManageAccess\([^)]*\),\s*getSpaceCapabilities\(/
for (const [name, src] of [['To-dos', todos], ['the project page', project]]) {
  if (!together.test(src)) fail(`${name} reads the capabilities only after the access answered`)
  if (!/Promise\.all\(\[[^\]]*getCallerProfile\(\)\]\)/.test(src)) fail(`${name} reads the caller only after the address`)
}
if (/=\s*canRead && query\.view === MY_WORK_VIEW \? await loadMyWork/.test(todos) || !/getSpaceTeam\(space\.id\),\s*\(async \(\) => \(query\.view === MY_WORK_VIEW \? await loadMyWork\(viewerProfileId\)/.test(todos)) {
  fail('To-dos reads My work after the Space\'s own rows, not with them')
}
if (/collaborator \? await listTasks\(/.test(project)) fail('a Collaborator\'s project page reads its to-dos after the rest of the page')
console.log('PERF-052: To-dos and the project page read in parallel rounds')
