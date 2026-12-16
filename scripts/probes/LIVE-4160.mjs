// LIVE-4160 probe: the Projects overhaul (LIVE-3952..4032) shipped To-dos, a project's own page, the Triage
// desk, Team load and My work across Spaces with no help article for any of them. Each needs a published
// article in the help center, and the invite roles article must name the Collaborator role it now offers.
import { existsSync, readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4160: ${m}`); process.exit(1) }
const need = {
  'your-to-dos': ['quick add', 'Team load', 'My work'],
  'project-page': ['Private project', 'Collaborator'],
  triage: ['File a request', 'Accept'],
  'team-load': ['forty'],
  'my-work': ['By due week'],
}
for (const [slug, words] of Object.entries(need)) {
  const path = `content/help/spaces/${slug}.md`
  if (!existsSync(path)) fail(`no help article at ${path}`)
  const md = readFileSync(path, 'utf8')
  if (!/^status: published$/m.test(md)) fail(`${path} is not published`)
  if (md.includes('—')) fail(`${path} has an em dash`)
  for (const w of words) if (!md.toLowerCase().includes(w.toLowerCase())) fail(`${path} never mentions "${w}"`)
}
const invite = readFileSync('content/help/spaces/invite-your-team.md', 'utf8')
if (!/\*\*Collaborator\*\*/.test(invite)) fail('invite-your-team.md still lists the retired Member role instead of Collaborator')
if (/\*\*Member\*\* is on the team/.test(invite)) fail('invite-your-team.md still offers the retired Member role')
console.log('LIVE-4160: To-dos, project page, Triage, Team load and My work each have a published help article')
