// LIVE-4076: the "Who" box on /admin/team "Add someone" searches people as the admin types (owner 2026-12-16: "Why
// isn't this auto searching users?"). It must be a real combobox that looks people up by name, @handle or email
// through an admin-only action, and posts the picked @handle (or email) the add action already understands.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const bad = []

const page = read('app/(main)/admin/team/page.tsx')
if (!page.includes('<TeamWhoPicker search={searchTeamPeopleAction} />')) bad.push('the Add someone form does not use the type-ahead Who box')
if (/<Input name="who"/.test(page)) bad.push('a plain Who input is still on the page')

const picker = read('components/team/team-who-picker.tsx')
for (const [needle, why] of [
  ['role="combobox"', 'the box is not a combobox'],
  ['aria-activedescendant=', 'the highlighted person is not announced'],
  ['role="listbox"', 'there is no list of people'],
  ['role="option"', 'list rows are not options'],
  ["e.key === 'ArrowDown'", 'arrow keys do not move through the list'],
  ["e.key === 'Escape'", 'Escape does not close the list'],
  ['aria-live="polite"', 'result counts are not announced'],
  ['name="who"', 'the picked person is not posted as who'],
]) if (!picker.includes(needle)) bad.push(why)

const actions = read('app/(main)/admin/team/actions.ts')
const search = actions.match(/export async function searchTeamPeopleAction[\s\S]*?\n}\n/)?.[0] ?? ''
if (!search.includes("requireAdmin('admin')") || !search.includes('parseInput(')) bad.push('the search action is not admin-gated and parsed')

const team = read('lib/team/team.ts')
if (!/export async function searchTeamPeople[\s\S]*handle\.ilike[\s\S]*display_name\.ilike[\s\S]*ilike\('email'/.test(team)) bad.push('the search does not cover handle, name and email')
if (!read('lib/team/who-search.ts').includes('[(),%_\\\\*"]')) bad.push('typed text is not stripped of filter grammar before it reaches .or()')

if (bad.length) {
  console.error('LIVE-4076 FAIL\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4076 PASS')
